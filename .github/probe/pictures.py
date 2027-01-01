#!/usr/bin/env python3
"""
Temporary, not part of the app: prints pictures of the wiki to the log, scaled down, so that they can
be looked at where the wiki's image server cannot be reached. Each picture is a JPEG in base64, in
lines that start with "[IMG <number>]". To be taken out again before anything is merged.

Usage: python .github/probe/pictures.py "<width>:<file name>" ...
"""
import base64
import io
import json
import sys
import time
import urllib.parse
import urllib.request

from PIL import Image

AGENT = 'quest-data-sync/1.0'
API = 'https://escapefromtarkov.fandom.com/api.php'


def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': AGENT})
    with urllib.request.urlopen(request, timeout=120) as response:
        data = response.read()
    time.sleep(0.3)
    return data


def info(name):
    query = urllib.parse.urlencode({'action': 'query', 'titles': f'File:{name}', 'prop': 'imageinfo', 'iiprop': 'url|size|timestamp', 'format': 'json', 'formatversion': '2'})
    pages = json.loads(fetch(f'{API}?{query}')).get('query', {}).get('pages', [])
    found = (pages[0].get('imageinfo') or [None])[0] if pages else None
    return found


for number, arg in enumerate(sys.argv[1:], 1):
    width, name = arg.split(':', 1)
    width = int(width)
    try:
        found = info(name)
        if not found:
            print(f'[IMG {number}] missing name={name}', flush=True)
            continue
        image = Image.open(io.BytesIO(fetch(found['url'])))
        image.load()
        if image.mode in ('RGBA', 'LA', 'P'):
            rgba = image.convert('RGBA')
            back = Image.new('RGBA', rgba.size, (46, 52, 40, 255))
            image = Image.alpha_composite(back, rgba)
        image = image.convert('RGB')
        if image.width > width:
            image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
        out = io.BytesIO()
        image.save(out, 'JPEG', quality=74, optimize=True)
        data = base64.b64encode(out.getvalue()).decode('ascii')
        print(f'[IMG {number}] name={name} original={found["width"]}x{found["height"]} uploaded={found["timestamp"]} shown={image.width}x{image.height} bytes={len(out.getvalue())}', flush=True)
        for start in range(0, len(data), 4000):
            print(f'[IMG {number}] {data[start:start + 4000]}', flush=True)
        print(f'[IMG {number}] end', flush=True)
    except Exception as error:  # a picture that cannot be read is reported and the rest go on
        print(f'[IMG {number}] failed name={name} {type(error).__name__}: {error}', flush=True)
