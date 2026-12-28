import unittest

from backend.services.problems import Problem
from backend.services.subtitles import read, to_srt

# Vowel signs, a joiner (rakaransaya, yansaya) and a non-joiner.
SINHALA = ["ශ්\u200dරී ලංකා මාතා", "විද්\u200dයාව කෞතුක", "සිංදුවක් කියන්න", "ක්\u200cෂ ෛ"]


def lines(*pairs):
    return [{"t": t, "lyric": lyric} for t, lyric in pairs]


def srt(*cues):
    return "\n".join(f"{i}\n{a} --> {b}\n{w}\n" for i, (a, b, w) in enumerate(cues, 1))


class Writing(unittest.TestCase):
    def test_ends_at_the_next_line_a_break_the_limit_or_the_song(self):
        made = to_srt(lines((1, "one"), (3.5, "two"), (5, ""), (20, "three"), (60, "four")), 63.25)
        self.assertEqual(made["text"], srt(
            ("00:00:01,000", "00:00:03,500", "one"), ("00:00:03,500", "00:00:05,000", "two"),
            ("00:00:20,000", "00:00:30,000", "three"), ("00:01:00,000", "00:01:03,250", "four")))

    def test_leaves_out_and_counts(self):
        made = to_srt(lines((None, "not yet"), (None, ""), (2, "a"), (0, ""), (99, "after the end")), 50)
        self.assertEqual((made["captions"], made["untimed"], made["late"]), (1, 1, 1))
        self.assertEqual(to_srt(lines((None, "x"), (1, "")))["captions"], 0)

    def test_out_of_order_and_together(self):
        text = to_srt(lines((5, "c"), (1, "a"), (1, "b --> x")))["text"]
        self.assertEqual(text, srt(("00:00:01,000", "00:00:05,000", "a\nb -> x"), ("00:00:05,000", "00:00:15,000", "c")))

    def test_long_times(self):
        self.assertIn("01:00:00,000 --> 01:00:10,000", to_srt(lines((3599.9999, "a")))["text"])


class Reading(unittest.TestCase):
    def refused(self, name, data, says):
        with self.assertRaises(Problem) as got:
            read(name, data if isinstance(data, bytes) else data.encode())
        self.assertIn(says, str(got.exception))

    def test_round_trip(self):
        song = lines(*((i * 4.25, w) for i, w in enumerate(SINHALA)), (17, ""), (30, "last"))
        text = to_srt(song, 40)["text"]
        for data in (text.encode(), text.replace("\n", "\r\n").encode("utf-8-sig"),
                     text.replace("\n", "\r").encode(), text.encode("utf-16")):
            self.assertEqual(read("a.srt", data), song)

    def test_vtt(self):
        data = ("WEBVTT - x\n\nSTYLE\n::cue { color: red }\n\nNOTE not words\nat all\n\nintro\n"
                "00:01.500 --> 00:03.000 align:start\n<v Nimal><c.big>ආදරේ</c> &amp; <00:02.000>me\n\n"
                "1:00:04.000 --> 1:00:05.000\nlater\n")
        self.assertEqual(read("a.vtt", data.encode()), lines((1.5, "ආදරේ & me"), (3, ""), (3604, "later")))

    def test_lrc(self):
        data = ("[ti:Song]\r\n[ar:Someone]\r\n[offset:+500]\r\n[00:10.50][01:00.00]එකතු වෙලා\r\n"
                "[00:14]<00:14.00>one <00:14.50>two\r\nno time\r\n[00:20:25]\r\n")
        self.assertEqual(read("a.LRC", data.encode()), lines(
            (10, "එකතු වෙලා"), (13.5, "one two"), (None, "no time"), (19.75, ""), (59.5, "එකතු වෙලා")))

    def test_overlapping_and_unsorted(self):
        got = read("a.srt", srt(("00:00:10,000", "00:00:30,000", "b"), ("00:00:01,000", "00:00:12,000", "a"),
                                ("00:00:10,000", "00:00:11,000", "c"), ("00:00:33,000", "00:00:20,000", "d")).encode())
        self.assertEqual(got, lines((1, "a"), (10, "b c"), (33, "d")))

    def test_untidy_files(self):
        got = read("a.srt", ("1\n00:00:01,000 --> 00:00:02,000\n<i>one</i>\ntwo\n2\n00:00:03,000 --> 00:00:04,000\n"
                             "{\\an8}1999\n\n3\n00:00:05,000 --> 00:00:06,000\n♪\n").encode())
        self.assertEqual(got, lines((1, "one two"), (3, "1999"), (5, "")))

    def test_text_is_only_text(self):
        got = read("a.srt", srt(("00:00:01,000", "00:00:02,000", "<img src=x onerror=alert(1)> a < b")).encode())
        self.assertEqual(got[0]["lyric"], "<img src=x onerror=alert(1)> a < b")

    def test_bad_files(self):
        ok = srt(("00:00:01,000", "00:00:02,000", "a"))
        self.refused("a.txt", ok, "Choose a subtitle file")
        self.refused("srt", "x", "no timed words")
        self.refused("a.srt", "just words", "no timed words")
        self.refused("a.srt", srt(("00:00:01,000", "00:00:02,000", "")), "no timed words")
        self.refused("a.lrc", "[ti:x]\nwords", "no timed words")
        self.refused("a.srt", ok + "\n00:0x --> 00:03\nb", "line 5")
        self.refused("a.srt", b"\x89PNG\r\n\x1a\n\0\0", "UTF-8")
        self.refused("a.srt", "é".encode("latin-1"), "UTF-8")
        self.refused("a.srt", b"x" * (1024 * 1024 + 1), "1 MB")
        self.refused("a.srt", srt(("00:00:01,000", "00:00:02,000", "x" * 501)), "500")
        self.refused("a.lrc", "[00:01]a\n" * 2001, "2000")


if __name__ == "__main__":
    unittest.main()
