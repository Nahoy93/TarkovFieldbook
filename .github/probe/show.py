#!/usr/bin/env python3
"""
Temporary, not part of the app: prints a picture to the log as JPEG in base64, at its full size.

Usage: python .github/probe/show.py <tag> <picture>
"""
import base64
import sys

import cv2

tag, path = sys.argv[1:3]
image = cv2.imread(path, cv2.IMREAD_COLOR)
ok, data = cv2.imencode('.jpg', image, [cv2.IMWRITE_JPEG_QUALITY, 90])
text = base64.b64encode(data.tobytes()).decode('ascii')
print(f'[{tag}] size={image.shape[1]}x{image.shape[0]} bytes={len(data)}', flush=True)
for start in range(0, len(text), 4000):
    print(f'[{tag}] {text[start:start + 4000]}', flush=True)
print(f'[{tag}] end', flush=True)
