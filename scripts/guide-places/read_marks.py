#!/usr/bin/env python3
"""
Step 3 of making scripts/data/guide-places.json (see README.md here): reads the places that the
matched guide pictures mark in red, and places them on the interactive map.

A place is a red ring or outline that the base map does not have: a hole in a red shape that is round
or box-like, with a thin red line around it, also when a label or a leader line joins that line, or a
red circle's arc of half a turn or more. Bold letters (thick lines around small holes), arrows, lines,
dots, zones and legends are left out. Each place gets how well the picture and the base map agree
around it (-1 to 1): a low value is a legend, an inset or a picture that matched only in part.

Writes the places (by picture, with each place's position in the picture too, for the review) and, if
a folder is given, review sheets: the guide picture around each place beside the base map around the
place found, the least agreeing first. Their labels are `<picture number>#<place number>`.

Usage: python scripts/guide-places/read_marks.py out/matched out/marks.json [out/sheets]
"""
import json
import math
import os
import sys

import cv2
import numpy as np


def red_mask(image):
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    h, s, v = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
    return ((h <= 10) | (h >= 168)) & (s >= 110) & (v >= 80)


def new_red(picture, transform, base):
    """The picture's red that the base map, turned and scaled onto the picture, does not have."""
    h, w = picture.shape[:2]
    inverse = cv2.invertAffineTransform(transform)
    warped = cv2.warpAffine(base, inverse, (w, h), flags=cv2.INTER_LINEAR)
    inside = cv2.warpAffine(np.full(base.shape[:2], 255, np.uint8), inverse, (w, h)) > 0
    red = red_mask(picture)
    lab = cv2.cvtColor(picture, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab_base = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB).astype(np.float32)
    changed = np.sqrt(((lab - lab_base) ** 2).sum(axis=2)) > 35
    # The base's own red, a little wider (the two pictures are not drawn alike), is no mark.
    base_red = cv2.dilate(red_mask(warped).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    return (red & ~base_red & changed & inside) | (red & ~inside), warped, inside, red


def agreement(picture, warped, inside, red, cx, cy, radius):
    """How well the picture and the base agree around a place: the correlation of their grey levels,
    the red left out."""
    h, w = picture.shape[:2]
    half = int(max(40, 2.5 * radius))
    x0, x1, y0, y1 = max(0, int(cx) - half), min(w, int(cx) + half), max(0, int(cy) - half), min(h, int(cy) + half)
    if x1 - x0 < 10 or y1 - y0 < 10:
        return -1.0

    def grey(image):
        return cv2.GaussianBlur(cv2.cvtColor(image[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 1.5)

    a, b = grey(picture), grey(warped)
    keep = inside[y0:y1, x0:x1] & ~(cv2.dilate(red[y0:y1, x0:x1].astype(np.uint8), np.ones((7, 7), np.uint8)) > 0)
    if keep.sum() < 200:
        return -1.0
    a, b = a[keep] - a[keep].mean(), b[keep] - b[keep].mean()
    denominator = math.sqrt(float((a * a).sum() * (b * b).sum()))
    return float((a * b).sum() / denominator) if denominator > 0 else -1.0


def circle_fit(points):
    """Least squares circle through points (x, y): centre, radius, median relative error, share of the turn covered."""
    x, y = points[:, 0].astype(np.float64), points[:, 1].astype(np.float64)
    (d, e, f), *_ = np.linalg.lstsq(np.column_stack([x, y, np.ones_like(x)]), -(x * x + y * y), rcond=None)
    cx, cy = -d / 2, -e / 2
    r2 = cx * cx + cy * cy - f
    if r2 <= 0:
        return None
    r = math.sqrt(r2)
    error = float(np.median(np.abs(np.hypot(x - cx, y - cy) - r)) / r)
    sectors = np.floor((np.arctan2(y - cy, x - cx) + math.pi) / (2 * math.pi) * 36).astype(int) % 36
    return cx, cy, r, error, len(set(sectors.tolist())) / 36


def stroke_width(part, cx, cy, rays=32):
    """The median width of the red line around a hole, along rays from its centre."""
    h, w = part.shape
    widths = []
    for k in range(rays):
        dx, dy = math.cos(2 * math.pi * k / rays), math.sin(2 * math.pi * k / rays)
        run, on_line = 0, False
        for t in range(1, int(math.hypot(w, h))):
            x, y = int(round(cx + dx * t)), int(round(cy + dy * t))
            if not (0 <= x < w and 0 <= y < h):
                break
            if part[y, x]:
                on_line = True
                run += 1
            elif on_line:
                break
        if run:
            widths.append(run)
    return float(np.median(widths)) if widths else math.inf


def shapes(mask, size):
    """The rings, outlines and open circles in a mask: centres and radii in the picture."""
    w, h = size
    mask = cv2.morphologyEx(mask.astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    found = []
    for i in range(1, count):
        x, y, bw, bh, area = (int(v) for v in stats[i])
        if area < 20:
            continue
        part = np.pad((labels[y : y + bh, x : x + bw] == i).astype(np.uint8), 1)
        contours, hierarchy = cv2.findContours(part, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
        if hierarchy is None:
            continue
        rings = 0
        for contour, link in zip(contours, hierarchy[0]):
            if link[3] < 0:  # an outer edge, not a hole
                continue
            hole = cv2.contourArea(contour)
            if not 120 <= hole <= 0.2 * w * h:
                continue
            hx, hy, hw, hh = cv2.boundingRect(contour)
            fill = hole / max(hw * hh, 1)
            solidity = hole / max(cv2.contourArea(cv2.convexHull(contour)), 1)
            if fill < 0.6 or solidity < 0.9 or max(hw, hh) > 4 * max(min(hw, hh), 1):
                continue
            m = cv2.moments(contour)
            cx, cy = m['m10'] / m['m00'], m['m01'] / m['m00']
            if stroke_width(part, cx, cy) > 0.6 * math.sqrt(hole / math.pi):
                continue
            found.append({'kind': 'ring', 'px': x - 1 + cx, 'py': y - 1 + cy, 'radius': 0.5 * math.hypot(hw, hh)})
            rings += 1
        if rings or area < 40 or max(bw, bh) < 14:
            continue
        ys, xs = np.nonzero(labels[y : y + bh, x : x + bw] == i)
        fit = circle_fit(np.column_stack([xs, ys]))
        if fit and fit[3] < 0.12 and fit[4] >= 0.5 and 7 <= fit[2] <= 0.25 * max(w, h):
            found.append({'kind': 'arc', 'px': x + fit[0], 'py': y + fit[1], 'radius': fit[2]})
    # One place per mark: a double line gives two holes in one spot.
    found.sort(key=lambda f: f['radius'])
    out = []
    for f in found:
        if not any(math.hypot(f['px'] - o['px'], f['py'] - o['py']) < 0.5 * max(f['radius'], o['radius']) for o in out):
            out.append(f)
    return out


def tile(p, picture, base, size, place, index):
    """The guide picture around a place, beside the base map around the place found."""

    def crop(image, cx, cy, half):
        padded = cv2.copyMakeBorder(image, half, half, half, half, cv2.BORDER_CONSTANT, value=(0, 0, 0))
        part = padded[int(cy) : int(cy) + 2 * half, int(cx) : int(cx) + 2 * half]
        return cv2.resize(part, (200, 200), interpolation=cv2.INTER_AREA if half > 100 else cv2.INTER_LINEAR)

    half = int(max(50, place['pr'] * 2.5))
    left = crop(picture, place['px'], place['py'], half)
    cv2.drawMarker(left, (100, 100), (255, 255, 0), cv2.MARKER_CROSS, 16, 1)
    bh, bw = base.shape[:2]
    scale = math.hypot(*np.array(p['result']['transform'])[:, 0])
    right = crop(base, place['x'] * bw / size['mapWidth'], place['y'] * bh / size['mapHeight'], int(max(50, half * scale)))
    cv2.drawMarker(right, (100, 100), (0, 0, 255), cv2.MARKER_CROSS, 20, 2)
    out = np.hstack([left, np.full((200, 4, 3), 255, np.uint8), right])
    out = cv2.copyMakeBorder(out, 18, 4, 2, 2, cv2.BORDER_CONSTANT, value=(255, 255, 255))
    label = f"{p['n']}#{index} {p['file'][:26]} {place['kind'][0]} r={place['r']} a={place['agree']:.2f}"
    cv2.putText(out, label, (4, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 0, 0), 1)
    return out


def main(folder, out_path, sheets=None):
    data = json.load(open(os.path.join(folder, 'matches.json')))
    bases, out, tiles = {}, {}, []
    for p in data['pictures']:
        result = p['result']
        if not result.get('transform'):
            continue
        transform = np.array(result['transform'], np.float64)
        picture = cv2.imread(os.path.join(folder, 'pictures', result['picture']))
        if p['map'] not in bases:
            bases[p['map']] = cv2.imread(os.path.join(folder, 'base4096', f"{p['map']}.jpg"))
        base, size = bases[p['map']], data['bases'][p['map']]
        bh, bw = base.shape[:2]
        mask, warped, inside, red = new_red(picture, transform, base)
        places = []
        for m in shapes(mask, picture.shape[1::-1]):
            bx, by = cv2.transform(np.float32([[[m['px'], m['py']]]]), transform).reshape(2)
            if not (0 <= bx < bw and 0 <= by < bh):
                continue
            places.append(
                {
                    'kind': m['kind'],
                    'x': round(float(bx * size['mapWidth'] / bw)),
                    'y': round(float(by * size['mapHeight'] / bh)),
                    'r': round(float(m['radius'] * result['scale'] * size['mapWidth'] / bw)),
                    'px': round(m['px'], 1),
                    'py': round(m['py'], 1),
                    'pr': round(m['radius'], 1),
                    'agree': round(agreement(picture, warped, inside, red, m['px'], m['py'], m['radius']), 3),
                }
            )
        if places:
            out[p['file']] = {'n': p['n'], 'map': p['map'], 'quests': p['quests'], 'captions': p['captions'], 'places': places}
            if sheets:
                tiles += [(place['agree'], tile(p, picture, base, size, place, i)) for i, place in enumerate(places)]
    json.dump(out, open(out_path, 'w'), indent=1)
    print(f"{out_path}: {sum(len(e['places']) for e in out.values())} places in {len(out)} pictures")
    if sheets and tiles:
        os.makedirs(sheets, exist_ok=True)
        ordered = [t for _, t in sorted(tiles, key=lambda at: at[0])]
        for start in range(0, len(ordered), 12):
            group = ordered[start : start + 12]
            group += [np.full_like(ordered[0], 255)] * (-len(group) % 3)
            rows = [np.hstack(group[j : j + 3]) for j in range(0, len(group), 3)]
            cv2.imwrite(os.path.join(sheets, f'sheet-{start // 12:02d}.jpg'), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 85])


if __name__ == '__main__':
    main(*sys.argv[1:4])
