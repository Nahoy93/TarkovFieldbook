#!/usr/bin/env python3
"""
Temporary, not part of the app: prints enlarged parts of matched guide pictures beside the same part
of the base map, both with a grid in the map's units, so that a place can be read off by eye.

Usage: python .github/probe/crops.py out/matched "<picture number>:<x>,<y>:<half size>:<zoom>" ...
(x, y and the half size are in pixels of the matched picture, as diff_marks.py prints them.)
"""
import base64
import json
import os
import sys

import cv2
import numpy as np


def show(tag, image, quality=82):
    ok, data = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, quality])
    text = base64.b64encode(data.tobytes()).decode('ascii')
    print(f'[{tag}] size={image.shape[1]}x{image.shape[0]} bytes={len(data)}', flush=True)
    for start in range(0, len(text), 4000):
        print(f'[{tag}] {text[start:start + 4000]}', flush=True)
    print(f'[{tag}] end', flush=True)


def grid(image, to_map, step):
    """Lines at every `step` map units; to_map gives the map position of an image pixel."""
    h, w = image.shape[:2]
    (mx0, my0), (mx1, my1) = to_map(0, 0), to_map(w, h)
    for k in range(int(np.ceil(mx0 / step)) * step, int(mx1) + 1, step):
        u = round((k - mx0) / (mx1 - mx0) * w)
        cv2.line(image, (u, 0), (u, h), (255, 255, 255), 1)
        cv2.putText(image, str(k), (u + 3, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 3)
        cv2.putText(image, str(k), (u + 3, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
    for k in range(int(np.ceil(my0 / step)) * step, int(my1) + 1, step):
        v = round((k - my0) / (my1 - my0) * h)
        cv2.line(image, (0, v), (w, v), (255, 255, 255), 1)
        cv2.putText(image, str(k), (3, v - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 3)
        cv2.putText(image, str(k), (3, v - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
    return image


def main(folder, *wanted):
    data = json.load(open(os.path.join(folder, 'matches.json')))
    by_number = {p['n']: p for p in data['pictures']}
    for arg in wanted:
        number, centre, half, zoom = arg.split(':')
        p = by_number[int(number)]
        result = p['result']
        transform = np.array(result['transform'], np.float64)
        picture = cv2.imread(os.path.join(folder, 'pictures', result['picture']))
        base = cv2.imread(os.path.join(folder, 'base4096', f"{p['map']}.jpg"))
        size = data['bases'][p['map']]
        bh, bw = base.shape[:2]
        h, w = picture.shape[:2]
        cx, cy = (int(v) for v in centre.split(','))
        half, zoom = int(half), int(zoom)
        x0, y0 = max(0, min(w - 2 * half, cx - half)), max(0, min(h - 2 * half, cy - half))
        side = 2 * half * zoom
        part = cv2.resize(picture[y0 : y0 + 2 * half, x0 : x0 + 2 * half], (side, side), interpolation=cv2.INTER_CUBIC)
        # An output pixel (u, v) is the picture's (x0 + u / zoom, y0 + v / zoom), which the transform puts on the base.
        to_picture = np.array([[1 / zoom, 0, x0], [0, 1 / zoom, y0], [0, 0, 1]], np.float64)
        to_base = np.vstack([transform, [0, 0, 1]]) @ to_picture
        same = cv2.warpAffine(base, to_base[:2], (side, side), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)

        def to_map(u, v):
            bx, by, _ = to_base @ np.array([u, v, 1.0])
            return bx * size['mapWidth'] / bw, by * size['mapHeight'] / bh

        step = 50 if to_map(side, side)[0] - to_map(0, 0)[0] < 700 else 100
        print(f"[GRID {number}] {p['file']} on {p['map']}: picture pixels {x0},{y0} to {x0 + 2 * half},{y0 + 2 * half}; map {to_map(0, 0)[0]:.0f},{to_map(0, 0)[1]:.0f} to {to_map(side, side)[0]:.0f},{to_map(side, side)[1]:.0f}; lines every {step} map units", flush=True)
        show(f'GRID {number}', np.hstack([grid(part, to_map, step), np.full((side, 8, 3), 255, np.uint8), grid(same, to_map, step)]))


if __name__ == '__main__':
    main(*sys.argv[1:])
