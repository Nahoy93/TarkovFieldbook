#!/usr/bin/env python3
"""
Step 5 of making scripts/data/guide-places.json (see README.md here): the places read_marks.py found,
without those the review dropped (review.json), by picture: the file's key as the app looks pictures
up (no "File:", spaces for underscores, lower case), the map, and each place's x, y and radius in the
map's units.

Usage: python scripts/guide-places/export.py out/marks.json scripts/guide-places/review.json scripts/data/guide-places.json
"""
import datetime
import json
import re
import sys


def file_key(name):
    """As fileKey in scripts/data/wiki.ts."""
    return re.sub(r'^(?:file|image)\s*:', '', name, flags=re.I).replace('_', ' ').strip().lower()


def main(marks_path, review_path, out_path):
    marks = json.load(open(marks_path))
    drop = json.load(open(review_path))['drop']
    pictures = {}
    for file, entry in marks.items():
        dropped = drop.get(file, {}).get('places', [])
        if dropped == 'all':
            continue
        places = [[p['x'], p['y'], max(1, p['r'])] for i, p in enumerate(entry['places']) if i not in dropped]
        if places:
            pictures[file_key(file)] = {'map': entry['map'], 'places': places}
    about = (
        "Places that the quests' guide pictures on the Escape from Tarkov Wiki mark in red, on the wiki's interactive maps: "
        "x, y and radius in the map's units. Made by matching each picture with the base picture of the map and reading "
        'its red rings and outlines; every place was checked by eye. See scripts/guide-places/README.md.'
    )
    lines = [f'    {json.dumps(key)}: {json.dumps(pictures[key], separators=(", ", ": "))}' for key in sorted(pictures)]
    with open(out_path, 'w') as f:
        # One picture per line keeps the file easy to review in a diff.
        f.write('{\n')
        f.write(f'  "about": {json.dumps(about)},\n')
        f.write(f'  "made": "{datetime.date.today().isoformat()}",\n')
        f.write('  "pictures": {\n' + ',\n'.join(lines) + '\n  }\n}\n')
    print(f'{out_path}: {sum(len(v["places"]) for v in pictures.values())} places in {len(pictures)} pictures')


if __name__ == '__main__':
    main(*sys.argv[1:4])
