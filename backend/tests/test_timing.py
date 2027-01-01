import importlib.util
import json
import unittest
from unittest import mock

from backend.services import timing
from backend.services.problems import Problem
from backend.tests.test_services import Case

HAS_NUMPY = importlib.util.find_spec("numpy") is not None


def sing(parts, seconds):
    """Something like singing: each line is a tune of its own, with a breath after."""
    import numpy as np
    rate = timing.RATE
    out = np.random.default_rng(1).normal(0, 1e-5, int(seconds * rate))
    for at, name, long in parts:
        notes = np.random.default_rng(sum(map(ord, name)) * 977).uniform(120, 900, (10, 3))
        each = int(long * rate / 10)
        t = np.arange(each) / rate
        for n, tones in enumerate(notes):
            start = int(at * rate) + n * each
            out[start:start + each] += sum(np.sin(2 * np.pi * hz * t) for hz in tones) * 0.1 * np.minimum(1, (each / rate - t) * 20)
    return out.astype("f4")


def ask(*lyrics, **times):
    return [{"lyric": x, "t": times.get(f"t{i}")} for i, x in enumerate(lyrics)]


@unittest.skipUnless(HAS_NUMPY, "needs numpy, from backend/setup.sh")
class Finding(unittest.TestCase):
    def close(self, got, want):
        self.assertEqual(len(got), len(want))
        for a, b in zip(got, want):
            self.assertAlmostEqual(a, b, delta=0.35, msg=f"{got} should be {want}")

    def test_finds_lines_and_the_breaks_between_them(self):
        a, b, c, d = "la la la sea", "da da da sky", "na na na sun", "ra ra ra sand"
        sound = sing([(5, a, 3.4), (9, b, 3.4), (25, c, 3.4), (29, d, 3.4)], 40)
        self.close(timing.fit(sound, ask("", a, b, "", c, d, "")), [0, 5, 9, 12.4, 25, 29, 32.4])

    def test_skips_a_chorus_that_is_sung_but_not_written(self):
        a, b, c, d = "la la la sea", "da da da sky", "na na na sun", "ra ra ra sand"
        chorus = lambda t: [(t, a, 3.4), (t + 4, b, 3.4)]  # noqa: E731
        sound = sing([*chorus(5), *chorus(13), (21, c, 3.4), (25, d, 3.4), *chorus(29)], 40)
        got = timing.fit(sound, ask(a, b, c, d, a, b))
        self.close(got[2:], [21, 25, 29, 33])
        # With sections, it's the first chorus, and all of it.
        lines = ask(a, b, c, d, a, b)
        for i, name in ((0, "Chorus"), (2, "Verse"), (4, "Chorus")):
            lines[i]["section"] = name
        self.close(timing.fit(sound, lines), [5, 9, 21, 25, 29, 33])

    def test_times_already_set_stay(self):
        a, b, c = "la la la sea", "da da da sky", "na na na sun"
        sound = sing([(5, a, 3.4), (9, b, 3.4), (13, c, 3.4)], 20)
        got = timing.fit(sound, ask(a, b, c, t1=8.87))
        self.assertEqual(got[1], 8.87)
        self.close(got, [5, 8.87, 13])

    def test_says_when_it_cannot(self):
        import numpy as np
        with self.assertRaises(ValueError):
            timing.fit(np.zeros(timing.RATE * 20, "f4"), ask("one"))
        with self.assertRaises(ValueError):
            timing.fit(np.zeros(10, "f4"), ask("one"))
        with self.assertRaises(OverflowError):
            timing.fit(sing([(5, "x", 9)], 20), ask(*"abcdefgh", t0=5, t7=5.4))


class Job(Case):
    def test_lines_that_come_back_are_known_by_their_words(self):
        self.assertEqual(timing.key("La la, la!"), timing.key("la la la"))
        self.assertEqual(timing.key("ශ්\u200dරී ගමන"), timing.key("ශ්රී  ගමන."))
        self.assertNotEqual(timing.key("මල"), timing.key("මාල"))
        self.assertGreater(timing.size("රෝස තොල් සිඹිමි"), timing.size("රෝස"))

    def test_a_job(self):
        code, seen = [0], []

        class Runner:
            log = ""

            def run(self, cmd, on_line):
                with open(cmd[-1], encoding="utf-8") as fh:
                    lines = json.load(fh)
                on_line("50%\n")
                with open(cmd[-1], "w", encoding="utf-8") as fh:
                    json.dump([n + 1.0 for n in range(len(lines))], fh)
                return code[0]

        find = lambda lines: timing.find(self.p, self.sheets, Runner(), mock.Mock(side_effect=lambda *x: seen.append(x)), "a", lines)  # noqa: E731
        self.song("a")
        with self.assertRaises(Problem):
            find(ask("one"))
        self.put(self.sheets.path("a").rsplit("/", 1)[0], "vocals.mp3")
        self.assertEqual(find(ask("මල්", "two")), [{"lyric": "මල්", "t": 1.0}, {"lyric": "two", "t": 2.0}])
        self.assertEqual(seen[-1], ("Finding each line", 0.5))
        for bad in (3, 4, 1):
            code[0] = bad
            with self.assertRaises(Problem):
                find(ask("one"))
        with self.assertRaisesRegex(Problem, "out of order"):
            find(ask("one", "two", "three", t0=9, t1=3))
        with self.assertRaisesRegex(Problem, "no words left"):
            find(ask("one", "", t0=9))
        import os
        self.assertEqual(os.listdir(self.p.work), [])


if __name__ == "__main__":
    unittest.main()
