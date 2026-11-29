#!/usr/bin/env python3
"""
Research step (temporary, never merged): where do the wiki's quest guide maps mark a place?

Each guide picture that looks like a marked map is registered against the base picture of the
wiki's interactive map of its quest's map (SIFT features, RANSAC similarity transform). Its red
marks (circles, outlines, dots) that the base picture does not have are then placed on the base
map, in the interactive map's own units (the units of the markers in maps.json).

Writes to the output folder:
  places.json        every picture: the map it matched, how well (and the transform), the marks found
  pictures/*.jpg     the guide pictures as matched (at most 1600 px; 800 px when they did not match)
  base4096/*.jpg     each base map as matched, to look at the marks again offline
  base/*.jpg         each base map at 2048 px, for screenshots

Usage: python research/register.py research/candidates.json research-out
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
MIN_INLIERS = 40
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


def red_mask(image):
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    return ((h <= 10) | (h >= 168)) & (s >= 110) & (v >= 80)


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


def marks(picture, transform, base_image):
    """Red marks the base map does not have: their centres in the picture, with shape facts."""
    h, w = picture.shape[:2]
    inverse = cv2.invertAffineTransform(transform)
    warped = cv2.warpAffine(base_image, inverse, (w, h), flags=cv2.INTER_LINEAR)
    inside = cv2.warpAffine(np.full(base_image.shape[:2], 255, np.uint8), inverse, (w, h)) > 0
    red = red_mask(picture)
    lab = cv2.cvtColor(picture, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab_base = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB).astype(np.float32)
    changed = np.sqrt(((lab - lab_base) ** 2).sum(axis=2)) > 35
    mask = (red & ~red_mask(warped) & changed & inside) | (red & ~inside)
    mask = cv2.morphologyEx(mask.astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    count, labels, stats, centroids = cv2.connectedComponentsWithStats(mask, connectivity=8)
    minimum = max(24, 0.0002 * w * h)
    out = []
    for i in range(1, count):
        x, y, bw, bh, area = (int(v) for v in stats[i])
        if area < minimum:
            continue
        part = (labels[y : y + bh, x : x + bw] == i).astype(np.uint8)
        contours, _ = cv2.findContours(part, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        contour = max(contours, key=cv2.contourArea)
        filled = max(float(cv2.contourArea(contour)), 1.0)
        (ex, ey), radius = cv2.minEnclosingCircle(contour)
        hull = cv2.convexHull(contour)
        solidity = area / max(float(cv2.contourArea(hull)), 1.0)
        perimeter = max(float(cv2.arcLength(contour, True)), 1.0)
        circularity = 4 * math.pi * filled / perimeter**2
        (_, _), (rw, rh), _ = cv2.minAreaRect(contour)
        elongation = max(rw, rh) / max(min(rw, rh), 1.0)
        # A ring (open or closed) or an outline: its middle. A dot or a filled shape: its centre of mass.
        ring = solidity < 0.45 and radius > 6
        cx, cy = (x + ex, y + ey) if ring else (float(centroids[i][0]), float(centroids[i][1]))
        out.append(
            {
                'px': round(cx, 1),
                'py': round(cy, 1),
                'area': area,
                'radius': round(float(radius), 1),
                'solidity': round(solidity, 2),
                'fill': round(area / filled, 2),
                'ring': bool(ring),
                'circularity': round(circularity, 2),
                'elongation': round(elongation, 1),
                'box': [x, y, bw, bh],
            }
        )
    # Rings and outlines first, then round dots, then the rest (text, arrows), larger first.
    out.sort(key=lambda m: (not m['ring'], not (m['circularity'] > 0.6 and m['solidity'] > 0.8), -m['area']))
    return out, int((red & inside).sum()), int(inside.sum())


def debug_picture(picture, found, transform, base_image, path):
    h, w = picture.shape[:2]
    left = picture.copy()
    for m in found:
        x, y, bw, bh = m['box']
        cv2.rectangle(left, (x, y), (x + bw, y + bh), (60, 220, 60), 2)
        cv2.drawMarker(left, (int(m['px']), int(m['py'])), (255, 255, 0), cv2.MARKER_CROSS, 22, 3)
    corners = cv2.transform(np.float32([[[0, 0]], [[w, 0]], [[w, h]], [[0, h]]]), transform).reshape(-1, 2)
    bh_, bw_ = base_image.shape[:2]
    pad = 0.15 * max(np.ptp(corners[:, 0]), np.ptp(corners[:, 1]), 200)
    x0, y0 = (int(max(0, v)) for v in corners.min(0) - pad)
    x1, y1 = int(min(bw_, corners[:, 0].max() + pad)), int(min(bh_, corners[:, 1].max() + pad))
    if x1 - x0 < 20 or y1 - y0 < 20:
        x0, y0, x1, y1 = 0, 0, bw_, bh_
    right = base_image[y0:y1, x0:x1].copy()
    cv2.polylines(right, [np.int32(corners - (x0, y0))], True, (0, 230, 255), 2)
    for m in found:
        bx, by = cv2.transform(np.float32([[[m['px'], m['py']]]]), transform).reshape(2)
        r = max(12, int(0.02 * max(right.shape[:2])))
        cv2.circle(right, (int(bx - x0), int(by - y0)), r, (40, 40, 255), 4)
        cv2.circle(right, (int(bx - x0), int(by - y0)), 3, (255, 255, 255), -1)
    height = 420
    left = cv2.resize(left, (max(1, round(w * height / h)), height), interpolation=cv2.INTER_AREA)
    right = cv2.resize(right, (max(1, round(right.shape[1] * height / right.shape[0])), height), interpolation=cv2.INTER_AREA)
    gap = np.full((height, 8, 3), 255, np.uint8)
    cv2.imwrite(path, np.hstack([left, gap, right]), [cv2.IMWRITE_JPEG_QUALITY, 72])


COLOURS = {
    'exit': (80, 200, 80),
    'scavExit': (40, 210, 230),
    'sharedExit': (230, 200, 60),
    'transit': (230, 120, 170),
    'boss': (60, 60, 230),
    'cultist': (160, 60, 160),
    'raider': (120, 60, 200),
    'locked': (40, 140, 255),
    'key': (0, 215, 255),
    'keycard': (0, 215, 255),
    'cache': (60, 100, 150),
    'quest': (200, 60, 230),
    'switch': (255, 255, 255),
}


def overlay(plan, image, path):
    out = image.copy()
    h, w = out.shape[:2]
    for kind, x, y in plan['markers']:
        colour = COLOURS.get(kind)
        if colour is None:
            continue
        p = (int(x / plan['width'] * w), int(y / plan['height'] * h))
        cv2.circle(out, p, 6, (20, 20, 20), -1)
        cv2.circle(out, p, 4, colour, -1)
    cv2.imwrite(path, out, [cv2.IMWRITE_JPEG_QUALITY, 80])


def main(source, folder):
    started = time.time()
    data = json.load(open(source))
    plans = {p['mapId']: p for p in data['plans']}
    pictures = data['pictures']
    for sub in ('pictures', 'base4096', 'base'):
        os.makedirs(os.path.join(folder, sub), exist_ok=True)
    cache = os.path.join(folder, '..', 'research-cache')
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
        bases[map_id] = {'width': bw, 'height': bh}
        small = fit(base_image, 2048)
        cv2.imwrite(os.path.join(folder, 'base', f'{map_id}.jpg'), small, [cv2.IMWRITE_JPEG_QUALITY, 82])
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
        to_map = np.array([[plan['width'] / bw, 0, 0], [0, plan['height'] / bh, 0]])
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
            found, red, inside = marks(picture, transform, base_image)
            for m in found:
                bx, by = cv2.transform(np.float32([[[m['px'], m['py']]]]), transform).reshape(2)
                m['x'], m['y'] = round(float(bx * to_map[0, 0]), 1), round(float(by * to_map[1, 1]), 1)
                m['r'] = round(m['radius'] * result['scale'] * to_map[0, 0], 1)
            name = f'{p["n"]:03d}-{map_id}.jpg'
            cv2.imwrite(os.path.join(folder, 'pictures', name), picture, [cv2.IMWRITE_JPEG_QUALITY, 88])
            result.update(status='ok' if found else 'nomark', marks=found[:12], redShare=round(red / max(inside, 1), 4), size=list(picture.shape[1::-1]), picture=name)
            p['results'][map_id] = result
            log(f'  {p["n"]:3d} {p["file"][:48]:48s} inliers {result["inliers"]:4d}/{result["matches"]:4d} scale {result["scale"]:.2f} angle {result["angle"]:6.1f} marks {len(found)}')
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
    json.dump(out, open(os.path.join(folder, 'places.json'), 'w'), indent=1)
    log('summary', json.dumps(summary), f'{time.time() - started:.0f} s')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
