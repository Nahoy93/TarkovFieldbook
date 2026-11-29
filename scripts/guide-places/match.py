#!/usr/bin/env python3
"""
Step 2 of making scripts/data/guide-places.json (see README.md here): matches each candidate guide
picture with the base picture of the wiki's interactive map of the maps it may show (SIFT features,
a RANSAC similarity transform: shift, turn and scale), and keeps the best match per picture.

Writes to the output folder:
  matches.json       every picture: the map it matched, how well, and the transform (picture to base)
  pictures/*.jpg     the guide pictures as matched (at most 1600 px; 800 px when none matched)
  base4096/*.jpg     each base map as matched

Needs Python 3.12 or later, `pip install opencv-python-headless==5.1.0.95 numpy`, and the wiki's image
server (static.wikia.nocookie.net). Takes about ten minutes on a GitHub Actions runner.

Usage: python scripts/guide-places/match.py out/candidates.json out/matched
"""
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request

import cv2
import numpy as np

AGENT = 'quest-data-sync/1.0'
BASE_WIDTH = 4096  # base maps are matched at this width (or their own, when smaller)
WORK = 1600  # guide pictures are worked on at most this size
MIN_INLIERS = 40  # fewer agreeing features than this is no match
PAUSE = 0.25


def log(*args):
    print(*args, flush=True)


def fetch(url):
    """The bytes at a URL (or a local path, for tests), or None."""
    if not url.startswith('http'):
        with open(url, 'rb') as f:
            return f.read()
    for attempt in range(5):
        try:
            request = urllib.request.Request(url, headers={'User-Agent': AGENT, 'Accept': 'image/png,image/jpeg,image/*;q=0.8'})
            with urllib.request.urlopen(request, timeout=120) as response:
                data = response.read()
            time.sleep(PAUSE)
            return data
        except urllib.error.HTTPError as error:
            if error.code in (400, 403, 404, 410):
                log('  http', error.code, url)
                return None
            log('  retry', attempt + 1, 'http', error.code, url)
        except Exception as error:  # network hiccups
            log('  retry', attempt + 1, type(error).__name__, url)
        time.sleep(2 ** attempt)
    return None


def thumb(url, width):
    if not url.startswith('http'):
        return url
    return url.replace('/revision/latest', f'/revision/latest/scale-to-width-down/{width}', 1)


def decode(data, background=(46, 52, 40)):
    """BGR picture; transparent parts become the map panel's colour."""
    if data is None:
        return None
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
    if image is None:
        return None
    if image.dtype != np.uint8:
        image = cv2.convertScaleAbs(image, alpha=255.0 / max(1, int(image.max())))
    if image.ndim == 2:
        return cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
    if image.shape[2] == 4:
        alpha = image[:, :, 3:4].astype(np.float32) / 255
        back = np.array(background, np.float32).reshape(1, 1, 3)
        return (image[:, :, :3].astype(np.float32) * alpha + back * (1 - alpha)).astype(np.uint8)
    return image[:, :, :3]


def fit(image, size):
    h, w = image.shape[:2]
    scale = min(1.0, size / max(h, w))
    if scale < 1:
        image = cv2.resize(image, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    return image


CLAHE = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))


def gray(image):
    return CLAHE.apply(cv2.cvtColor(image, cv2.COLOR_BGR2GRAY))


def register(sift, picture_gray, base):
    keypoints, descriptors = sift.detectAndCompute(picture_gray, None)
    if descriptors is None or len(keypoints) < 20:
        return {'matches': 0, 'inliers': 0}
    pairs = base['flann'].knnMatch(descriptors, k=2)
    good = [p[0] for p in pairs if len(p) == 2 and p[0].distance < 0.75 * p[1].distance]
    result = {'matches': len(good), 'inliers': 0}
    if len(good) < MIN_INLIERS:
        return result
    source = np.float32([keypoints[m.queryIdx].pt for m in good])
    target = np.float32([base['keypoints'][m.trainIdx].pt for m in good])
    transform, mask = cv2.estimateAffinePartial2D(source, target, method=cv2.RANSAC, ransacReprojThreshold=6.0, maxIters=20000, confidence=0.999)
    if transform is None:
        return result
    result.update(
        transform=transform,
        inliers=int(mask.sum()),
        scale=float(math.hypot(transform[0, 0], transform[1, 0])),
        angle=float(math.degrees(math.atan2(transform[1, 0], transform[0, 0]))),
    )
    return result


def main(source, folder):
    started = time.time()
    data = json.load(open(source))
    plans = {p['mapId']: p for p in data['plans']}
    pictures = data['pictures']
    for sub in ('pictures', 'base4096'):
        os.makedirs(os.path.join(folder, sub), exist_ok=True)
    cache = os.path.join(folder, 'downloads')
    os.makedirs(cache, exist_ok=True)

    # The guide pictures, once.
    for n, p in enumerate(pictures):
        path = os.path.join(cache, f'{n}.bin')
        if not os.path.exists(path):
            raw = fetch(p['url'])
            if raw is not None:
                open(path, 'wb').write(raw)
        p['n'] = n
        p['results'] = {}
    log(f'pictures downloaded: {sum(os.path.exists(os.path.join(cache, f"{n}.bin")) for n in range(len(pictures)))} of {len(pictures)} ({time.time() - started:.0f} s)')

    sift_base = cv2.SIFT_create(nfeatures=150000, contrastThreshold=0.02)
    sift = cv2.SIFT_create(nfeatures=20000, contrastThreshold=0.02)
    bases = {}
    for map_id, plan in plans.items():
        wanted = [p for p in pictures if map_id in p['maps']]
        base_image = decode(fetch(thumb(plan['image'], BASE_WIDTH)))
        if base_image is None:
            log(f'{map_id}: no base picture')
            continue
        bh, bw = base_image.shape[:2]
        bases[map_id] = {'width': bw, 'height': bh, 'mapWidth': plan['width'], 'mapHeight': plan['height']}
        cv2.imwrite(os.path.join(folder, 'base4096', f'{map_id}.jpg'), base_image, [cv2.IMWRITE_JPEG_QUALITY, 85])
        if not wanted:
            continue
        t = time.time()
        keypoints, descriptors = sift_base.detectAndCompute(gray(base_image), None)
        flann = cv2.FlannBasedMatcher(dict(algorithm=1, trees=5), dict(checks=64))
        flann.add([descriptors])
        flann.train()
        base = {'keypoints': keypoints, 'flann': flann}
        log(f'{map_id}: base {bw}x{bh}, {len(keypoints)} features in {time.time() - t:.0f} s, {len(wanted)} pictures')
        for p in wanted:
            path = os.path.join(cache, f'{p["n"]}.bin')
            picture = decode(open(path, 'rb').read()) if os.path.exists(path) else None
            if picture is None:
                p['results'][map_id] = {'status': 'download'}
                continue
            picture = fit(picture, WORK)
            result = register(sift, gray(picture), base)
            transform = result.pop('transform', None)
            # A transform that shrinks the picture to a point matches many features to one spot.
            if transform is None or result['inliers'] < MIN_INLIERS or not 0.1 < result['scale'] < 10:
                result['status'] = 'nomatch'
                p['results'][map_id] = result
                continue
            result['transform'] = [[round(float(v), 6) for v in row] for row in transform]
            name = f'{p["n"]:03d}-{map_id}.jpg'
            cv2.imwrite(os.path.join(folder, 'pictures', name), picture, [cv2.IMWRITE_JPEG_QUALITY, 88])
            result.update(status='matched', size=list(picture.shape[1::-1]), picture=name)
            p['results'][map_id] = result
            log(f'  {p["n"]:3d} {p["file"][:48]:48s} inliers {result["inliers"]:4d}/{result["matches"]:4d} scale {result["scale"]:.2f} angle {result["angle"]:6.1f}')
        del base, flann, keypoints, descriptors

    # The best map per picture; a picture that matched none is kept small, to look at.
    summary = {}
    for p in pictures:
        results = p.pop('results')
        matched = {k: v for k, v in results.items() if v.get('transform')}
        best = max((matched or results).items(), key=lambda kv: kv[1].get('inliers', 0), default=(None, {'status': 'nomap'}))
        p['map'], p['result'] = best
        for map_id, r in results.items():
            if map_id != best[0] and r.get('picture'):
                os.remove(os.path.join(folder, 'pictures', r['picture']))
        path = os.path.join(cache, f'{p["n"]}.bin')
        if not p['result'].get('picture') and os.path.exists(path):
            picture = decode(open(path, 'rb').read())
            if picture is not None:
                name = f'{p["n"]:03d}-none.jpg'
                cv2.imwrite(os.path.join(folder, 'pictures', name), fit(picture, 800), [cv2.IMWRITE_JPEG_QUALITY, 80])
                p['result']['picture'] = name
        summary[p['result']['status']] = summary.get(p['result']['status'], 0) + 1
    out = {'seconds': round(time.time() - started), 'summary': summary, 'bases': bases, 'pictures': pictures}
    json.dump(out, open(os.path.join(folder, 'matches.json'), 'w'), indent=1)
    log('summary', json.dumps(summary), f'{time.time() - started:.0f} s')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
