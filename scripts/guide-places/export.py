#!/usr/bin/env python3
"""
Step 5 of making scripts/data/guide-places.json (see README.md here): the places read_marks.py found,
without those the review dropped and with those the review placed by hand (review.json), by picture:
the file's key as the app looks pictures up (no "File:", spaces for underscores, lower case), the map,
and each place's x, y and radius in the map's units.

Usage: python scripts/guide-places/export.py out/marks.json scripts/guide-places/review.json scripts/data/guide-places.json [--update]

With --update, for a run on only some pictures (the new ones after a game update): the pictures the
file has keep their places, but for those this run read, which are written anew; the pictures the
review adds by hand are added if the file does not have them.
"""
import datetime
import json
import re
import sys


def file_key(name):
    """As fileKey in scripts/data/wiki.ts."""
    return re.sub(r'^(?:file|image)\s*:', '', name, flags=re.I).replace('_', ' ').strip().lower()


def read_json(path):
    with open(path) as f:
        return json.load(f)


def main(marks_path, review_path, out_path, *flags):
    marks = read_json(marks_path)
    review = read_json(review_path)
    drop = review['drop']
    # What the file has for the pictures this run did not read (--update), by the file's key.
    read = {file_key(file) for file in marks}
    kept = {key: entry for key, entry in read_json(out_path)['pictures'].items() if key not in read} if '--update' in flags else {}
    pictures = {}
    for file, entry in marks.items():
        dropped = drop.get(file, {}).get('places', [])
        if dropped == 'all':
            continue
        places = [[p['x'], p['y'], max(1, p['r'])] for i, p in enumerate(entry['places']) if i not in dropped]
        if places:
            pictures[file_key(file)] = {'map': entry['map'], 'places': places}
    for file, entry in review.get('add', {}).items():
        key = file_key(file)
        if key in kept:
            # Kept as the file has it, with what the review added when the file was made.
            continue
        if key in pictures and pictures[key]['map'] != entry['map']:
            raise SystemExit(f'{file}: added on {entry["map"]}, read on {pictures[key]["map"]}')
        known = pictures.setdefault(key, {'map': entry['map'], 'places': []})['places']
        known.extend([x, y, max(1, r)] for x, y, r in entry['places'])
    pictures.update(kept)
    about = (
        "Places that the quests' guide pictures on the Escape from Tarkov Wiki mark, on the wiki's interactive maps: "
        "x, y and radius in the map's units. Made by matching each picture with the base picture of the map and reading "
        'its red rings and outlines, and by hand for pictures drawn in another style or marked in other ways; every '
        'place was checked by eye. See scripts/guide-places/README.md.'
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
    main(*sys.argv[1:])
