#!/usr/bin/env python3
"""
Temporary research, the third run (see research/cultists.ts): what the wiki's cultist pictures mark,
to place the cultist areas on the interactive maps. Prints JSON and pictures (JPEG, base64) between
marker lines in the log, since the sandbox that reads the log cannot load the wiki's pictures.

For each picture: its match with its map (scripts/guide-places/match.py), the coloured areas it has
that the map has not (by colour, each with its smallest enclosing circle in map units), the rings that
scripts/guide-places/read_marks.py read, the picture itself, and the map around it with these drawn.
For each map: its picture with a grid in map units, to place by hand what did not match.

Usage, after match.py out/candidates.json out/matched and read_marks.py out/matched out/marks.json out/sheets:
  python research/cultists.py out
"""
import base64
import json
import os
import sys

import cv2
import numpy as np

HUES = {
    'red': [(0, 10), (168, 180)],
    'orange': [(11, 22)],
    'yellow': [(23, 35)],
    'green': [(36, 85)],
    'cyan': [(86, 100)],
    'blue': [(101, 130)],
    'purple': [(131, 167)],
}
DRAW = {'red': (0, 0, 255), 'orange': (0, 140, 255), 'yellow': (0, 230, 255), 'green': (0, 200, 0), 'cyan': (255, 255, 0), 'blue': (255, 80, 0), 'purple': (255, 0, 200)}


def jpeg(image, width, quality=72):
    h, w = image.shape[:2]
    if w > width:
        image = cv2.resize(image, (width, round(h * width / w)), interpolation=cv2.INTER_AREA)
    return cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, quality])[1].tobytes()


def grid(base, info, step):
    """The map's picture with lines every `step` map units, labelled."""
    image = base.copy()
    h, w = image.shape[:2]
    sx, sy = w / info['mapWidth'], h / info['mapHeight']
    for u in range(0, int(info['mapWidth']) + 1, step):
        x = round(u * sx)
        cv2.line(image, (x, 0), (x, h), (255, 255, 0), 3)
        cv2.putText(image, str(u), (x + 6, 70), cv2.FONT_HERSHEY_SIMPLEX, 2.4, (255, 255, 0), 6)
    for v in range(0, int(info['mapHeight']) + 1, step):
        y = round(v * sy)
        cv2.line(image, (0, y), (w, y), (255, 255, 0), 3)
        cv2.putText(image, str(v), (8, y - 12), cv2.FONT_HERSHEY_SIMPLEX, 2.4, (255, 255, 0), 6)
    return image


def zones(picture, base, transform, info):
    """The coloured areas the picture has and the map has not, by colour, in map units."""
    h, w = picture.shape[:2]
    inverse = cv2.invertAffineTransform(transform)
    warped = cv2.warpAffine(base, inverse, (w, h), flags=cv2.INTER_LINEAR)
    inside = cv2.warpAffine(np.full(base.shape[:2], 255, np.uint8), inverse, (w, h)) > 0
    hsv = cv2.cvtColor(picture, cv2.COLOR_BGR2HSV)
    lab = cv2.cvtColor(picture, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab_base = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB).astype(np.float32)
    changed = np.sqrt(((lab - lab_base) ** 2).sum(axis=2)) > 30
    saturated = (hsv[:, :, 1] >= 90) & (hsv[:, :, 2] >= 70)
    unit = info['mapWidth'] / info['width']  # map units per pixel of the base picture
    scale = float(np.hypot(transform[0, 0], transform[1, 0]))
    found = []
    for name, ranges in HUES.items():
        hue = np.zeros((h, w), bool)
        for lo, hi in ranges:
            hue |= (hsv[:, :, 0] >= lo) & (hsv[:, :, 0] <= hi)
        mask = (saturated & changed & inside & hue).astype(np.uint8) * 255
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
        count, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
        for i in range(1, count):
            area = int(stats[i, cv2.CC_STAT_AREA])
            if area < 0.0004 * h * w:
                continue
            points = cv2.findNonZero((labels == i).astype(np.uint8))
            (cx, cy), r = cv2.minEnclosingCircle(points)
            hull = cv2.convexHull(points)
            fill = area / max(1.0, cv2.contourArea(hull))
            bx, by = transform @ np.array([cx, cy, 1.0])
            on_base = cv2.transform(hull.astype(np.float32).reshape(-1, 1, 2), transform).reshape(-1, 2)
            step = max(1, len(on_base) // 40)
            found.append(
                {
                    'colour': name,
                    'pixels': area,
                    'fill': round(fill, 2),
                    'x': round(float(bx) * unit),
                    'y': round(float(by) * unit),
                    'r': round(r * scale * unit),
                    'hull': [[round(float(x) * unit), round(float(y) * unit)] for x, y in on_base[::step]],
                    'inPicture': [round(cx), round(cy), round(r)],
                }
            )
    return found


def sheet(base, info, transform, size, found, rings):
    """The map around the picture, with the coloured areas' outlines and circles and the rings drawn."""
    image = base.copy()
    unit = info['mapWidth'] / info['width']
    for z in found:
        colour = DRAW[z['colour']]
        hull = np.int32([[x / unit, y / unit] for x, y in z['hull']]).reshape(-1, 1, 2)
        cv2.polylines(image, [hull], True, colour, 4)
        cv2.circle(image, (round(z['x'] / unit), round(z['y'] / unit)), round(z['r'] / unit), colour, 3, lineType=cv2.LINE_AA)
    for ring in rings:
        cv2.circle(image, (round(ring['x'] / unit), round(ring['y'] / unit)), max(6, round(ring['r'] / unit)), (255, 255, 255), 5, lineType=cv2.LINE_AA)
    w, h = size
    corners = cv2.transform(np.float32([[[0, 0]], [[w, 0]], [[w, h]], [[0, h]]]), transform).reshape(-1, 2)
    cv2.polylines(image, [np.int32(corners).reshape(-1, 1, 2)], True, (255, 255, 255), 2)
    x0, y0 = np.maximum(0, corners.min(axis=0) - 80).astype(int)
    x1, y1 = np.minimum([image.shape[1], image.shape[0]], corners.max(axis=0) + 80).astype(int)
    return image[y0:y1, x0:x1]


def main(root):
    folder = os.path.join(root, 'matched')
    matches = json.load(open(os.path.join(folder, 'matches.json')))
    marks_path = os.path.join(root, 'marks.json')
    marks = json.load(open(marks_path)) if os.path.exists(marks_path) else {}
    images, out = [], {'bases': matches['bases'], 'pictures': []}
    bases = {m: cv2.imread(os.path.join(folder, 'base4096', f'{m}.jpg')) for m in matches['bases']}
    for p in matches['pictures']:
        result = p['result']
        entry = {k: p.get(k) for k in ('n', 'file', 'map', 'captions')}
        entry.update({k: result.get(k) for k in ('status', 'inliers', 'matches', 'scale', 'angle', 'size', 'transform')})
        path = os.path.join(folder, 'pictures', result['picture']) if result.get('picture') else None
        picture = cv2.imread(path) if path and os.path.exists(path) else None
        if picture is not None:
            images.append((f'picture-{p["n"]}-{p["file"]}', jpeg(picture, 1400, 80)))
        entry['rings'] = marks.get(p['file'], {}).get('places', [])
        if result.get('transform') and picture is not None:
            transform = np.array(result['transform'], np.float64)
            info = matches['bases'][p['map']]
            entry['zones'] = zones(picture, bases[p['map']], transform, info)
            images.append((f'zones-{p["n"]}-{p["map"]}', jpeg(sheet(bases[p['map']], info, transform, picture.shape[1::-1], entry['zones'], entry['rings']), 1600, 78)))
        out['pictures'].append(entry)
    for map_id, info in matches['bases'].items():
        if bases.get(map_id) is not None:
            images.append((f'grid-{map_id}', jpeg(grid(bases[map_id], info, 500), 2000, 72)))
    print('=== RESEARCH cultists marks START ===')
    print(json.dumps(out))
    print('=== RESEARCH cultists marks END ===')
    for name, data in images:
        encoded = base64.b64encode(data).decode()
        print(f'=== IMAGE {name} START ({len(data)} bytes) ===')
        for i in range(0, len(encoded), 12000):
            print(encoded[i : i + 12000])
        print(f'=== IMAGE {name} END ===')


if __name__ == '__main__':
    main(sys.argv[1])
