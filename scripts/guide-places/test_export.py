"""
Checks of export.py (step 5 in README.md here). They need only Python's standard library:

    python -m unittest discover -s scripts/guide-places -p "test_*.py"
"""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import export  # noqa: E402


def place(x, y, r):
    return {'kind': 'ring', 'x': x, 'y': y, 'r': r}


class ExportTest(unittest.TestCase):
    def export(self, marks, review, file=None, *flags):
        """Runs export.py on a run's marks, a review and (for --update) the file as it was; returns the pictures it wrote."""
        with tempfile.TemporaryDirectory() as folder:
            paths = [os.path.join(folder, name) for name in ('marks.json', 'review.json', 'guide-places.json')]
            for path, value in zip(paths, (marks, {'drop': {}, 'add': {}, **review}, file)):
                if value is not None:
                    with open(path, 'w') as f:
                        json.dump(value, f)
            export.main(*paths, *flags)
            with open(paths[2]) as f:
                written = json.load(f)
            self.assertRegex(written['made'], r'^\d{4}-\d{2}-\d{2}$')
            return written['pictures']

    def test_a_whole_run_writes_what_was_read_without_the_dropped_and_with_the_added(self):
        marks = {
            'Truck_Map.png': {'map': 'customs', 'places': [place(10, 20, 30), place(40, 50, 0)]},
            'Wrong_Map.png': {'map': 'woods', 'places': [place(1, 2, 3)]},
        }
        review = {
            'drop': {'Truck_Map.png': {'places': [0], 'why': 'A letter.'}, 'Wrong_Map.png': {'places': 'all', 'why': 'Wrong part.'}},
            'add': {'Truck_Map.png': {'map': 'customs', 'places': [[70, 80, 90]], 'why': 'An arrow.'}, 'Hand_Map.png': {'map': 'woods', 'places': [[5, 6, 7]], 'why': 'Another style.'}},
        }
        self.assertEqual(
            self.export(marks, review),
            {'truck map.png': {'map': 'customs', 'places': [[40, 50, 1], [70, 80, 90]]}, 'hand map.png': {'map': 'woods', 'places': [[5, 6, 7]]}},
        )

    def test_a_run_on_some_pictures_keeps_the_places_of_the_others(self):
        file = {
            'about': '',
            'made': '2026-11-29',
            'pictures': {
                'old map.png': {'map': 'woods', 'places': [[1, 2, 3], [5, 6, 7]]},
                'again map.png': {'map': 'customs', 'places': [[9, 9, 9]]},
                'gone map.png': {'map': 'customs', 'places': [[8, 8, 8]]},
            },
        }
        marks = {
            'Again_Map.png': {'map': 'customs', 'places': [place(100, 200, 30)]},
            'Gone_Map.png': {'map': 'customs', 'places': [place(1, 1, 1)]},
            'New_Map.png': {'map': 'reserve', 'places': [place(300, 400, 50)]},
        }
        review = {
            'drop': {'Gone_Map.png': {'places': 'all', 'why': 'The picture has no mark now.'}},
            # The first was added in the run that made the file: its place is in the file already.
            'add': {'Old_Map.png': {'map': 'woods', 'places': [[5, 6, 7]], 'why': 'An arrow.'}, 'Arrow_Map.png': {'map': 'shoreline', 'places': [[11, 12, 13]], 'why': 'An arrow.'}},
        }
        self.assertEqual(
            self.export(marks, review, file, '--update'),
            {
                # Not read in this run: as the file had it, and the review's place is not added twice.
                'old map.png': {'map': 'woods', 'places': [[1, 2, 3], [5, 6, 7]]},
                # Read again: what the run read replaces what the file had.
                'again map.png': {'map': 'customs', 'places': [[100, 200, 30]]},
                # Read for the first time, and added by hand for the first time.
                'new map.png': {'map': 'reserve', 'places': [[300, 400, 50]]},
                'arrow map.png': {'map': 'shoreline', 'places': [[11, 12, 13]]},
                # 'gone map.png' was read again and all of it dropped: it has no places any more.
            },
        )


if __name__ == '__main__':
    unittest.main()
