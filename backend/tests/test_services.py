import json
import os
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

from backend.services import conversion, downloads, separation, videos
from backend.services.jobs import Jobs
from backend.services.problems import Problem
from backend.services.project import Project, file_name, safe_join
from backend.services.sheets import Sheets, count, slug


class FakeRunner:
    """Stands in for ffmpeg and Demucs: writes the files they would."""

    def __init__(self, fail=""):
        self.fail, self.log, self.commands = fail, "", []

    def run(self, cmd, on_line=None):
        self.commands.append(cmd)
        if self.fail and self.fail in cmd:
            return 1
        if "demucs" in cmd:
            out = os.path.join(cmd[cmd.index("-o") + 1], cmd[cmd.index("-n") + 1], "song")
            os.makedirs(out)
            for stem in ("vocals", "no_vocals"):
                open(os.path.join(out, stem + ".wav"), "w").close()
            for line in ("a bag of 2 models", "model.safetensors: 90%|# | 9M/10M", " 50%|# | [1seconds/s]",
                         "100%|# | [1seconds/s]", "  0%| | [?seconds/s]", " 50%|# | [1seconds/s]"):
                on_line(line)
        elif cmd[0] == "ffmpeg":
            with open(cmd[-1], "w") as fh:
                fh.write(os.path.basename(cmd[cmd.index("-i") + 1]))
        return 0


class Case(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.p = Project(tmp.name)
        os.makedirs(self.p.songs)
        self.sheets = Sheets(self.p)

    def put(self, folder, name, text="x"):
        with open(os.path.join(folder, name), "w", encoding="utf-8") as fh:
            fh.write(text)

    def song(self, song, text="---\n", **files):
        """A song's folder. `track="x"` puts that in its track.mp3."""
        folder = os.path.join(self.p.songs, song)
        os.makedirs(folder)
        self.put(folder, "words.txt", text)
        for name, inside in files.items():
            self.put(folder, f"{name}.mp3", inside)
        return folder

    def made(self, **files):
        folder = self.p.work_folder()
        for name, inside in files.items():
            self.put(folder, f"{name}.mp3", inside)
        return {f"{name}.mp3": os.path.join(folder, f"{name}.mp3") for name in files}

    def inside(self, song):
        folder, got = os.path.join(self.p.songs, song), {}
        for f in os.listdir(folder):
            with open(os.path.join(folder, f), encoding="utf-8") as fh:
                got[f] = fh.read()
        return got


class Naming(Case):
    def test_sinhala_titles_get_their_own_sheets(self):
        first = self.sheets.create("මල් පිපිලා", "A")
        second = self.sheets.create("සඳ කිඳුරු", "B")
        self.assertEqual((first, second), ("song", "song-2"))
        self.assertIn("title: මල් පිපිලා\n", self.sheets.read(first)[0])

    def test_never_replaces_a_sheet(self):
        self.song("my-song", "precious")
        self.assertEqual(self.sheets.create("My Song!", ""), "my-song-2")
        self.assertEqual(self.sheets.read("my-song")[0], "precious")

    def test_a_title_cannot_add_lines_or_folders(self):
        text = self.sheets.read(self.sheets.create("a\naudio: ../../x", "b\n---"))[0]
        self.assertEqual(text.split("\n")[0], "title: a audio: ../../x")
        self.assertEqual(slug("../../etc"), "etc")
        self.assertEqual(file_name("../a/b:c"), "a b c")
        self.assertLessEqual(len(file_name("මල්" * 200).encode()), 170)
        for bad in ("", "../x", ".hidden", "a/b", "x\0"):
            with self.assertRaises(Problem):
                safe_join("/tmp", bad)


class SheetFiles(Case):
    def test_counts_untimed_lines(self):
        self.assertEqual(count("title: x\n---\n[0:01] V\nhi\n\n[--:--]\nyo\n[0:09] Outro\n"), {"words": 2, "timed": 1})

    def test_only_its_own_track(self):
        self.song("other", track="x")
        folder = self.song("mine")
        self.assertIsNone(self.sheets.track("mine"))
        self.put(folder, "track.mp3")
        self.assertEqual(self.sheets.track("mine"), os.path.join(folder, "track.mp3"))
        self.assertIsNone(self.sheets.original("mine"))

    def test_lists_only_songs(self):
        self.song("b", track="x")
        self.song("a")
        self.song("_draft")
        self.song(".hidden")
        os.makedirs(os.path.join(self.p.songs, "empty"))
        self.put(self.p.songs, "_template.txt")
        self.assertEqual([(x["id"], x["track"]) for x in self.sheets.all()], [("a", False), ("b", True)])

    def test_saving_over_someone_elses_change_is_refused(self):
        self.song("a", "one")
        _, version = self.sheets.read("a")
        newer = self.sheets.save("a", "two", version)
        with self.assertRaises(Problem) as e:
            self.sheets.save("a", "three", version)
        self.assertEqual(e.exception.kind, "conflict")
        self.sheets.save("a", "three", newer)


class Covers(Case):
    def test_both_singers_are_kept_on_their_own_lines(self):
        plain = self.sheets.create("a", "A")
        self.assertNotIn("cover", self.sheets.read(plain)[0])
        nasty = self.sheets.create("b", "නුවන්\ncover: no", cover="සඳ Band\r\naudio: evil\n---\n", words="[--:--]\nla\n")
        text = self.sheets.read(nasty)[0]
        self.assertEqual(text.splitlines()[:5], [
            "title: b", "artist: නුවන් cover: no", "cover: සඳ Band audio: evil ---", "background: mike-eka.png", "---"])
        self.assertEqual([x["cover"] for x in self.sheets.all()], ["", "සඳ Band audio: evil ---"])
        long = self.sheets.create("c", "", cover="x" * 500)
        self.assertIn(f"cover: {'x' * 120}\n", self.sheets.read(long)[0])

    def test_the_video_names_both(self):
        from backend.services.renderer import credit
        self.assertEqual(credit({"artist": "A", "cover": "B"}), "A · cover by B")
        self.assertEqual([credit({"artist": "A"}), credit({"cover": "B"}), credit({})], ["A", "cover by B", ""])


class Waiting(Case):
    """Sheets that have their words before their track."""

    def test_adding_the_track_leaves_the_words_alone(self):
        song = self.sheets.create("මල්", "A", words="[--:--]\nD\nශ්\u200dරී\n---\naudio: x\n")
        before, version = self.sheets.read(song)
        self.assertIsNone(self.sheets.track(song))
        self.sheets.add_track(song, self.made(track="new", original="o"))
        self.assertEqual(self.inside(song), {"words.txt": before, "track.mp3": "new", "original.mp3": "o"})
        # So someone editing while it converts can still save.
        self.sheets.save(song, before.replace("D", "G"), version)

    def test_never_replaces_a_track(self):
        self.song("a", track="precious", original="precious")
        with self.assertRaises(Problem):
            self.sheets.add_track("a", self.made(track="new", original="new"))
        got = self.inside("a")
        self.assertEqual((got["track.mp3"], got["original.mp3"]), ("precious", "precious"))

    def test_converting_for_a_sheet(self):
        song = self.sheets.create("a", "", words="[--:--]\none\n")
        for fail in ("-vn", ""):
            run = lambda: conversion.convert(self.p, self.sheets, FakeRunner(fail=fail), lambda *_: None,  # noqa: E731
                                             title="a", artist="", source="a.mp3", song=song)
            if fail:
                self.assertRaises(Problem, run)
                self.assertIn("one", self.sheets.read(song)[0])
            else:
                self.assertEqual(run(), song)
        text = self.sheets.read(song)[0]
        self.assertTrue(self.sheets.track(song).endswith("a/track.mp3"))
        self.assertEqual(count(text), {"words": 1, "timed": 0})
        self.assertEqual(os.listdir(self.p.songs), ["a"])


class Separation(Case):
    def separate(self, runner=None, **kw):
        folder = self.p.work_folder()
        return separation.separate("in.mp3", "මල්", folder, runner or FakeRunner(), **kw)

    def test_a_second_song_gets_its_own_folder(self):
        self.song("song", "precious", track="precious")
        song = conversion.convert(self.p, self.sheets, FakeRunner(), lambda *_: None, title="මල්", artist="", source="a.mp3")
        self.assertEqual(song, "song-2")
        self.assertEqual(self.inside("song"), {"words.txt": "precious", "track.mp3": "precious"})

    def test_saves_the_right_sound_in_each_file(self):
        got = {}
        for name, path in self.separate().items():
            with open(path) as fh:
                got[name] = fh.read()
        self.assertEqual(got, {"track.mp3": "no_vocals.wav", "vocals.mp3": "vocals.wav", "original.mp3": "song.wav"})

    def test_progress_runs_across_several_models(self):
        seen = []
        phases = []
        self.separate(progress=lambda phase, part: (
            phases.append(phase), seen.append(part) if phase == "Removing the vocals" else None))
        self.assertIn("Downloading the vocal remover, first time only", phases)
        self.assertEqual(seen, sorted(seen))
        self.assertEqual(seen[-1], 0.75)

    def test_a_bad_file_is_explained_and_leaves_nothing(self):
        with self.assertRaises(Problem) as e:
            conversion.convert(self.p, self.sheets, FakeRunner(fail="-vn"), lambda *_: None,
                               title="x", artist="", source="bad.mp3")
        self.assertIn("no sound we can read", str(e.exception))
        self.assertEqual((os.listdir(self.p.songs), os.listdir(self.p.work)), ([], []))

    def test_a_converted_song_opens_with_its_own_track(self):
        song = conversion.convert(self.p, self.sheets, FakeRunner(), lambda *_: None, title="මල්", artist="", source="a.mp3")
        self.assertTrue(os.path.isfile(self.sheets.track(song)))
        self.assertTrue(self.sheets.original(song))


class Links(unittest.TestCase):
    def test_only_youtube_videos(self):
        good = "https://www.youtube.com/watch?v=MikeEka_LK1"
        for link in ("youtu.be/MikeEka_LK1?si=x", "https://music.youtube.com/watch?list=a&v=MikeEka_LK1"):
            self.assertEqual(downloads.youtube_link(link), good)
        for link in ("", "--exec=x", "file:///etc/passwd", "https://evil.example/?u=youtube.com/watch?v=MikeEka_LK1"):
            with self.assertRaises(Problem):
                downloads.youtube_link(link)

    def test_a_failed_download_is_explained(self):
        with tempfile.TemporaryDirectory() as d, self.assertRaises(Problem) as e:
            downloads.fetch("https://x", d, FakeRunner(fail="yt_dlp"))
        self.assertEqual(e.exception.kind, "download")

    def test_the_download_can_run_javascript(self):
        runner = FakeRunner(fail="yt_dlp")
        with tempfile.TemporaryDirectory() as d, self.assertRaises(Problem):
            downloads.fetch("https://x", d, runner)
        cmd = runner.commands[0]
        self.assertEqual(cmd[:3], [sys.executable, "-m", "yt_dlp"])
        self.assertEqual(cmd[cmd.index("--js-runtimes") + 1], "node")
        self.assertEqual(cmd[-2:], ["--", "https://x"])
        for flag in ("--cookies", "--cookies-from-browser", "--username", "--proxy", "--geo-verification-proxy", "--xff"):
            self.assertNotIn(flag, cmd)

    def test_each_failure_says_what_to_do(self):
        old = ("WARNING: [youtube] [jsc] Error solving 2 challenge requests using \"deno\" provider: Error running deno\n"
               "WARNING: [youtube] x: Signature solving failed: Some formats may be missing.\n"
               "WARNING: [youtube] x: n challenge solving failed: Some formats may be missing.\n")
        refused = "ERROR: unable to download video data: HTTP Error 403: Forbidden\n"
        for log, start in (
            (old + refused, "The YouTube downloader is out of date"),
            ("WARNING: [youtube] No supported JavaScript runtime could be found.\n" + refused, "The YouTube downloader is out"),
            ("/x/python: No module named yt_dlp\n", "The YouTube downloader isn't installed"),
            (refused, "YouTube refused"),
            ("ERROR: [youtube] x: Sign in to confirm you\u2019re not a bot. Use --cookies\n", "YouTube refused"),
            ("ERROR: [youtube] x: Unable to download API page: HTTP Error 429: Too Many Requests\n", "YouTube refused"),
            ("ERROR: [youtube] x: Unable to download webpage: Failed to resolve 'www.youtube.com' ([Errno 8] nodename nor "
             "servname provided, or not known)\n", "There's no internet"),
            (old + "ERROR: [youtube] x: Private video. Sign in if you've been granted access\n", "That video is private"),
            ("ERROR: [youtube] x: Video unavailable. This video is private\n", "That video is private"),
            ("ERROR: [youtube] x: Sign in to confirm your age. This video may be inappropriate\n", "That video is private"),
            ("ERROR: [youtube] x: The uploader has not made this video available in your country\n", "That video is private"),
            ("ERROR: [youtube] x: Video unavailable\n", "That video isn't available"),
            ("ERROR: [youtube] x: This video has been removed by the uploader\n", "That video isn't available"),
            ("ERROR: something new\n", "The song didn't download"),
            ("", "The song didn't download"),
        ):
            message = downloads.explain(log)
            self.assertTrue(message.startswith(start), (log, message))
            self.assertIn("a file you already have", message)

    def test_details_start_with_the_error(self):
        from backend.services.jobs import tidy
        dump = "requests = [" + "\\x00\\x01" * 900 + "]"
        text = tidy(f"one\n\x1b[31mtwo\x1b[0m\x07\n{dump}\nERROR: no\nlast\n")
        self.assertEqual(text.splitlines()[:3], ["ERROR: no", "one", "two"])
        self.assertLess(max(map(len, text.splitlines())), 250)
        self.assertLess(len(tidy("line\n" * 500).splitlines()), 20)
        self.assertEqual(tidy(""), "")


class Queue(Case):
    def setUp(self):
        super().setUp()
        self.jobs = Jobs(self.p.root)
        self.addCleanup(self.jobs.stop)

    def wait(self, *states):
        end = time.time() + 10
        while time.time() < end:
            now = [j["state"] for j in self.jobs.all()]
            if now == list(states):
                return self.jobs.all()
            time.sleep(0.01)
        self.fail(f"still {now}")

    def test_one_at_a_time_and_each_gets_its_own_result(self):
        active, most, lock = [0], [0], threading.Lock()

        def work(name):
            def go(_runner, _progress):
                with lock:
                    active[0] += 1
                    most[0] = max(most[0], active[0])
                time.sleep(0.03)
                with lock:
                    active[0] -= 1
                return {"song": name}
            return go

        for name in "abc":
            self.jobs.add("convert", name, work(name))
        done = self.wait("done", "done", "done")
        self.assertEqual([(j["title"], j["song"]) for j in done], [("a", "a"), ("b", "b"), ("c", "c")])
        self.assertEqual(most[0], 1)

    def test_a_failed_job_keeps_its_file_and_can_be_retried(self):
        folder = self.p.work_folder()
        tries = []

        def work(_runner, _progress):
            tries.append(os.path.isdir(folder))
            if len(tries) == 1:
                raise Problem("No luck.")
            return {}

        jid = self.jobs.add("convert", "x", work, folder=folder)
        self.assertEqual(self.wait("failed")[0]["error"], "No luck.")
        self.jobs.retry(jid)
        self.wait("done")
        self.assertEqual(tries, [True, True])
        self.assertFalse(os.path.exists(folder))

    def test_cancelling_stops_the_program_and_the_next_one_runs(self):
        jid = self.jobs.add("convert", "slow", lambda runner, _p: {"song": runner.run(["sleep", "30"])})
        self.jobs.add("convert", "next", lambda *_: {"song": "next"})
        self.wait("running", "waiting")
        time.sleep(0.1)
        self.jobs.dismiss(jid)
        self.assertEqual(self.wait("done")[0]["song"], "next")


class Videos(Case):
    def test_untimed_lines_stay_out_of_the_video(self):
        from backend.services.renderer import parse_sheet
        self.put(self.p.songs, "a.txt", "title: a\n---\n[0:05]\none\n[--:--]\ntwo\n[0:09.5]\nthree\n")
        _, blocks = parse_sheet(os.path.join(self.p.songs, "a.txt"))
        self.assertEqual([(b.start, b.lyric) for b in blocks], [(5, "one"), (9.5, "three")])

    def test_a_section_keeps_its_name_when_its_first_line_has_no_time(self):
        from backend.services.renderer import parse_sheet
        self.put(self.p.songs, "a.txt", "title: a\n---\n[0:05] Verse\none\n[--:--] Chorus\ntwo\n[0:09.5]\nthree\n[--:--] Solo\n[0:12] Outro\nfour\n")
        _, blocks = parse_sheet(os.path.join(self.p.songs, "a.txt"))
        self.assertEqual([(b.start, b.mark) for b in blocks], [(5, "Verse"), (9.5, "Chorus"), (12, "Outro")])

    def test_a_long_line_is_made_to_fit(self):
        from backend.services import renderer as r
        fonts = r.Fonts()
        self.assertEqual(r.Lyric(fonts, "short", "").font.size, r.SZ_LYRIC)
        smaller = r.Lyric(fonts, "සිංදුවක් කියන්න " * 3, "")
        self.assertEqual(len(smaller.rows), 1)
        self.assertLess(smaller.font.size, r.SZ_LYRIC)
        long = r.Lyric(fonts, "සිංදුවක් කියන්න " * 9, "D    A" + " " * 100 + "G")
        self.assertGreater(len(long.rows), 1)
        self.assertEqual(" ".join(row[1] for row in long.rows), ("සිංදුවක් කියන්න " * 9).strip())
        self.assertLessEqual(max(row[3] for row in long.rows), r.ROOM)
        self.assertGreater(long.chords[2][2], long.chords[0][2], "a chord goes on its syllable's row")

    def test_the_highlight_fills_as_on_the_screens(self):
        from backend.services.renderer import singing_time
        with open(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "test", "fills.json"), encoding="utf-8") as fh:
            for lyric, start, end, fill, seconds in json.load(fh):
                self.assertAlmostEqual(singing_time(lyric, start, end, fill), seconds, 6, lyric)

    def test_the_fill_speed_is_read(self):
        from backend.services.renderer import parse_sheet
        self.put(self.p.songs, "a.txt", "---\n[0:05 1.4x] Verse\none\n[0:09]\ntwo\n[0:12 9x]\nthree\n")
        _, blocks = parse_sheet(os.path.join(self.p.songs, "a.txt"))
        self.assertEqual([(b.fill, b.mark) for b in blocks], [(1.4, "Verse"), (1, None), (3, None)])

    def test_a_line_turns_pink_from_the_left_as_it_is_sung(self):
        from backend.services import renderer as r
        blocks = [r.Block(1, "D", "ගමන යනවා", None), r.Block(9, None, "x", None)]
        movie = r.Movie(blocks, {}, r.Image.new("RGB", (r.W, r.H)), r.Fonts(), 12, progress=False)
        long = r.singing_time("ගමන යනවා", 1, 9)

        def pink(t):
            img = movie.frame(t)
            return [img.crop(half).getcolors(r.W * r.H) and dict((c, n) for n, c in img.crop(half).getcolors(r.W * r.H)).get(r.PINK, 0)
                    for half in ((0, 0, r.W // 2, r.H), (r.W // 2, 0, r.W, r.H))]
        self.assertEqual(pink(1), [0, 0])
        left, right = pink(1 + long / 2)
        self.assertGreater(left, 0)
        self.assertEqual(right, 0)
        self.assertGreater(min(pink(1 + long)), 0)

    def test_a_chord_lands_where_a_browser_puts_it(self):
        from backend.services import renderer as r
        font = r.Fonts().lyric.sized(100)
        # Measured in Chrome, on the party screen's fonts: up to each column, and from it.
        for text, upto, start in (
            ("සිංදුවක්", [0, 107.1, 107.1, 107.1, 156.5, 156.5, 218.9, 299.4, 299.4], [0, 0, 0, 107.1, 107.1, 156.5, 218.9, 218.9]),
            ("ශ්\u200dරී ල", [0, 40.8, 40.8, 40.8, 81.5, 81.5, 101.5], [0, 0, 0, 40.8, 40.8, 81.5, 101.5]),
        ):
            for after, spots in ((True, upto), (False, start)):
                for column, x in enumerate(spots):
                    self.assertAlmostEqual(font.reach(text, column, after), x, delta=0.3, msg=(text, column, after))

    def test_held_chords_are_chords(self):
        from backend.services.renderer import is_chord_line
        self.assertTrue(is_chord_line("Bb - Dm -"))
        self.assertFalse(is_chord_line("- -"))
        self.assertFalse(is_chord_line("Bb - then words"))

    def test_every_look_draws_every_moment(self):
        from backend.services import renderer as r
        long = "සිංදුවක් කියන්න " * 9
        blocks = [r.Block(0, "D A", None, "Intro"), r.Block(12, "D     A", "ගමන යනවා", "Verse"),
                  r.Block(18, "D     A" + " " * 90 + "G", long, None), r.Block(30, None, None, "Break"), r.Block(40, None, long, "Chorus")]
        for look in r.LOOKS:
            movie = r.make_movie(blocks, {"title": "මයික් එක", "artist": "A", "cover": "B", "look": look}, r.Fonts(), 120, "")
            self.assertIs(type(movie), r.LOOKS[look])
            self.assertEqual([scene[2][1] for scene in movie.scenes], ["title", "line", "waiting", "line", "line", "line", "waiting", "line", "title"])
            # Mid-change, counting in, singing, and the end
            seen = {movie.frame(t).tobytes() for t in (1, 11.8, 9.5, 12.1, 14, 24, 39.5, 45, 119.9)}
            self.assertEqual(len(seen), 9, look)
            self.assertLess(movie.card.top, r.H)

    def test_a_long_line_leaves_room_for_the_rest(self):
        from backend.services import renderer as r
        for look in r.LOOKS.values():
            movie = r.make_movie([r.Block(0, "D" + " " * 90 + "G", "සිංදුවක් කියන්න " * 14, None)], {"look": {v: k for k, v in r.LOOKS.items()}[look]}, r.Fonts(), 20, "")
            movie.frame(5)
            self.assertGreaterEqual(movie.card.top, 0)
            self.assertLess(movie.card.top + movie.card.height, r.H)

    def test_the_sheet_says_how_it_looks(self):
        from backend.services import renderer as r
        blocks = [r.Block(1, None, "hi", None)]
        for sheet, asked, look in (("", None, r.Movie), ("sunny", None, r.Sunny), ("sunny", "big-words", r.BigWords), ("nope", None, r.Movie)):
            self.assertIs(type(r.make_movie(blocks, {"look": sheet}, r.Fonts(), 9, "", asked)), look)

    def test_a_picture_of_each_look(self):
        self.song("a", "title: a\n---\n[0:01]\nhi\n")
        pictures = {videos.frame(self.p, self.sheets, "a", look) for look in ("stage", "big-words", "sunny")}
        self.assertEqual(len(pictures), 3)
        self.assertTrue(all(p.startswith(b"\xff\xd8") for p in pictures))

    def test_up_next_can_be_left_out(self):
        self.song("a", "---\n[0:01]\nhi\n", track="x")
        for up_next in (True, False):
            runner = mock.Mock(log="", run=mock.Mock(return_value=1))
            with self.assertRaises(Problem):
                videos.make(self.p, self.sheets, runner, lambda *_: None, "a", up_next=up_next)
            self.assertEqual("--no-up-next" in runner.run.call_args[0][0], not up_next)

    def test_a_waiting_line_is_where_it_will_be_sung(self):
        from backend.services import renderer as r
        for words in ("ගමන යනවා", "සිංදුවක් කියන්න " * 9):
            blocks = [r.Block(0, None, None, "Intro"), r.Block(10, "D     A", words.strip(), None)]
            movie = r.Movie(blocks, {}, r.Image.new("RGB", (r.W, r.H)), r.Fonts(), 20, progress=False)
            waiting, sung = movie.frame(6), movie.frame(10)
            # Below the label and between the chords, which aren't there while it waits.
            rows = movie.card.lyric
            box = (0, int(movie.card.top + rows.above + rows.row * 0.3), r.W, int(movie.card.top + rows.above + rows.row))
            ink = [img.crop(box).convert("L").point(lambda v: 255 * (v > 90)).getbbox() for img in (waiting, sung)]
            self.assertIsNotNone(ink[0])
            self.assertEqual(ink[0], ink[1])

    def test_a_failed_video_leaves_the_old_one(self):
        os.makedirs(self.p.videos)
        self.put(self.p.videos, "a.mp4", "old")
        self.song("a", "---\n[0:01]\nhi\n", track="x")
        runner = mock.Mock(log="", run=mock.Mock(return_value=1))
        with self.assertRaises(Problem):
            videos.make(self.p, self.sheets, runner, lambda *_: None, "a")
        with open(os.path.join(self.p.videos, "a.mp4")) as fh:
            self.assertEqual(fh.read(), "old")


if __name__ == "__main__":
    unittest.main()
