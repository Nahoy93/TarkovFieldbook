#!/usr/bin/env python3
"""
Temporary, not part of the app: for the pictures scripts/guide-places/match.py matched, finds what
each picture has that its base map does not (the marks), prints where each such part is on the map,
and prints the pictures to the log (scaled down, JPEG in base64) with the parts numbered.

Usage: python .github/probe/diff_marks.py out/matched [out/sheets]
"""
import base64
import json
import os
import sys

import cv2
import numpy as np


def show(tag, image, width, quality=74):
    h, w = image.shape[:2]
    if w > width:
        image = cv2.resize(image, (width, round(h * width / w)), interpolation=cv2.INTER_AREA)
    ok, data = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, quality])
    text = base64.b64encode(data.tobytes()).decode('ascii')
    print(f'[{tag}] size={image.shape[1]}x{image.shape[0]} bytes={len(data)}', flush=True)
    for start in range(0, len(text), 4000):
        print(f'[{tag}] {text[start:start + 4000]}', flush=True)
    print(f'[{tag}] end', flush=True)


def main(folder, sheets=None):
    data = json.load(open(os.path.join(folder, 'matches.json')))
    print('[MATCH] bases', json.dumps(data['bases']), flush=True)
    for p in data['pictures']:
        result = p['result']
        n = p['n']
        print(
            f"[MATCH] {n} {p['file']} | map {p['map']} | {result.get('status')} | inliers {result.get('inliers')} of {result.get('matches')} | "
            f"scale {result.get('scale')} angle {result.get('angle')} | size {result.get('size')} | transform {result.get('transform')}",
            flush=True,
        )
        path = os.path.join(folder, 'pictures', result.get('picture') or 'none')
        if not result.get('transform'):
            if os.path.exists(path):
                show(f'PIC {n}', cv2.imread(path), 1000)
            continue
        transform = np.array(result['transform'], np.float64)
        picture = cv2.imread(path)
        base = cv2.imread(os.path.join(folder, 'base4096', f"{p['map']}.jpg"))
        size = data['bases'][p['map']]
        bh, bw = base.shape[:2]
        h, w = picture.shape[:2]
        inverse = cv2.invertAffineTransform(transform)
        warped = cv2.warpAffine(base, inverse, (w, h), flags=cv2.INTER_LINEAR)
        inside = cv2.warpAffine(np.full(base.shape[:2], 255, np.uint8), inverse, (w, h)) > 0
        a = cv2.GaussianBlur(cv2.cvtColor(picture, cv2.COLOR_BGR2LAB), (5, 5), 0).astype(np.float32)
        b = cv2.GaussianBlur(cv2.cvtColor(warped, cv2.COLOR_BGR2LAB), (5, 5), 0).astype(np.float32)
        distance = np.sqrt(((a - b) ** 2).sum(axis=2))
        mask = ((distance > 45) & inside).astype(np.uint8) * 255
        mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        count, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
        parts = [i for i in sorted(range(1, count), key=lambda i: -stats[i, cv2.CC_STAT_AREA]) if stats[i, cv2.CC_STAT_AREA] >= 40][:24]
        unit = result['scale'] * size['mapWidth'] / bw  # map units per picture pixel
        print(f"[DIFF] {n} {p['file']}: {len(parts)} parts the base map does not have; {unit:.3f} map units per pixel of the {w}x{h} picture", flush=True)
        annotated = picture.copy()
        box = None
        for k, i in enumerate(parts):
            x, y, cw, ch, area = (int(v) for v in stats[i])
            mx, my = x + cw / 2, y + ch / 2
            bx, by = cv2.transform(np.float32([[[mx, my]]]), transform).reshape(2)
            colour = picture[labels == i].mean(axis=0)
            print(
                f"[DIFF] {n}#{k} box {x},{y} {cw}x{ch} area {area} | centre in picture {mx:.0f},{my:.0f} | on the map {bx * size['mapWidth'] / bw:.0f},{by * size['mapHeight'] / bh:.0f} "
                f"| {cw * unit:.0f}x{ch * unit:.0f} map units | colour rgb {colour[2]:.0f},{colour[1]:.0f},{colour[0]:.0f}",
                flush=True,
            )
            cv2.rectangle(annotated, (x - 4, y - 4), (x + cw + 4, y + ch + 4), (255, 255, 0), 2)
            cv2.putText(annotated, str(k), (x + cw + 8, y + ch + 4), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 0), 5)
            cv2.putText(annotated, str(k), (x + cw + 8, y + ch + 4), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 0), 2)
            if area >= 150:
                box = (x, y, x + cw, y + ch) if box is None else (min(box[0], x), min(box[1], y), max(box[2], x + cw), max(box[3], y + ch))
        show(f'ANN {n}', annotated, 1100)
        if box is not None and (box[2] - box[0]) < w * 0.7:
            x0, y0, x1, y1 = max(0, box[0] - 140), max(0, box[1] - 140), min(w, box[2] + 140), min(h, box[3] + 140)
            print(f'[CROP {n}] picture pixels {x0},{y0} to {x1},{y1}', flush=True)
            show(f'CROP {n}', np.hstack([annotated[y0:y1, x0:x1], warped[y0:y1, x0:x1]]), 1400, 80)
    if sheets and os.path.isdir(sheets):
        for name in sorted(os.listdir(sheets)):
            show(f'SHEET {name}', cv2.imread(os.path.join(sheets, name)), 1500, 78)


if __name__ == '__main__':
    main(*sys.argv[1:3])
