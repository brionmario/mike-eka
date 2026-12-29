"""The video shows the same as the screens: both read frontend/test/up-next.json."""

import json
import os
import unittest

from backend.services.upnext import Line, timed_lines, up_next

SHARED = os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "test", "up-next.json")


def says(cue):
    if not cue:
        return None
    return f"{'BIG' if cue.big else 'small'}: {cue.lyric}"


class UpNext(unittest.TestCase):
    def test_the_shared_examples(self):
        with open(SHARED, encoding="utf-8") as fh:
            songs = json.load(fh)["songs"]
        self.assertGreater(len(songs), 5)
        for song in songs:
            lines = timed_lines([Line(*line) for line in song["lines"]])
            for t, shown in song["cues"]:
                self.assertEqual(says(up_next(lines, t)), shown, (song["name"], t))
