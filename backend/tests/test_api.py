import http.client
import json
import os
import tempfile
import threading
import time
import unittest
import urllib.parse
from unittest import mock

from backend.api.routes import Studio
from backend.server import Server
from backend.services.problems import Problem
from backend.services.project import Project


class Api(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.p = Project(tmp.name)
        os.makedirs(self.p.songs)
        self.studio = Studio(self.p)
        self.server = Server(0, self.studio)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        self.addCleanup(self.studio.jobs.stop)

    def ask(self, path, body=None, method=None, **headers):
        host = f"127.0.0.1:{self.port}"
        head = {"Host": host, **({"Origin": f"http://{host}"} if body is not None else {})}
        head.update({k.replace("_", "-"): v for k, v in headers.items()})
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        c.request(method or ("GET" if body is None else "POST"), path,
                  body=body, headers={k: v for k, v in head.items() if v is not None})
        r = c.getresponse()
        data = r.read()
        c.close()
        return r, json.loads(data) if r.getheader("Content-Type") == "application/json" else data

    def put(self, song, text, name="words.txt"):
        os.makedirs(os.path.join(self.p.songs, song), exist_ok=True)
        with open(os.path.join(self.p.songs, song, name), "w", encoding="utf-8") as fh:
            fh.write(text)

    def wait(self):
        for _ in range(500):
            jobs = self.ask("/api/jobs")[1]["jobs"]
            if all(j["state"] in ("done", "failed") for j in jobs):
                return jobs
            time.sleep(0.01)
        self.fail("jobs never finished")

    def test_only_listens_on_this_computer(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")

    def test_only_its_own_page_may_ask(self):
        self.put("a", "title: a\n---\n")
        save = json.dumps({"id": "a", "text": "hacked", "version": self.studio.sheets.read("a")[1]})
        for headers in ({"Origin": "https://evil.example"}, {"Origin": None}, {"Origin": "null"},
                        {"Origin": "http://localhost:4173"},
                        {"Host": f"evil.example:{self.port}", "Origin": f"http://evil.example:{self.port}"},
                        {"Sec_Fetch_Site": "cross-site"}):
            self.assertEqual(self.ask("/api/song", save, **headers)[0].status, 403, headers)
        self.assertEqual(self.ask("/api/state", Host="evil.example")[0].status, 403)
        self.assertEqual(self.ask("/api/state", Sec_Fetch_Site="cross-site")[0].status, 403)
        self.assertEqual(self.ask("/", Host="evil.example")[0].status, 403)
        self.assertEqual(self.studio.sheets.read("a")[0], "title: a\n---\n")
        self.assertEqual(self.ask("/api/song", save)[0].status, 200)

    def test_serves_nothing_else(self):
        self.assertIn("default-src 'self'", self.ask("/api/ping")[0].getheader("Content-Security-Policy"))
        for path in ("/", "/studio/", "/server.py", "/songs/a/words.txt", "/../README.md",
                     "/api/video?name=../songs/a/words.txt", "/api/song?id=../README", "/api/song?id=..", "/api/song?id=a/..", "/api/track?id=../a", "/api/song?id=_template",
                     "/api/background?name=../x.png",
                     "/api/frame?id=a&background=../x.png", "/api/frame?id=a&background=words.txt", "/api/frame?id=a&look=nope", "/api/frame?id=nope"):
            self.assertIn(self.ask(path)[0].status, (400, 404), path)

    def test_a_missing_track_says_so(self):
        self.put("a", "title: a\n---\n")
        self.put("other", "x", "track.mp3")
        self.assertFalse(self.ask("/api/song?id=a")[1]["track"])
        self.assertEqual(self.ask("/api/track?id=a")[0].status, 404)

    def test_answers_are_never_kept(self):
        for path in ("/api/ping", "/api/state", "/nope"):
            self.assertEqual(self.ask(path)[0].headers["Cache-Control"], "no-store", path)

    def test_adding_songs(self):
        got = []

        def convert(_project, sheets, _runner, _progress, title, artist, source=None, cover="", **_):
            with open(source, "rb") as fh:
                got.append((title, fh.read()))
            return sheets.create(title, artist, cover=cover)

        self.studio.convert = convert
        q = urllib.parse.urlencode({"title": "මල්", "name": "මල්.MP3", "artist": "A", "cover": "B\ntitle: no"})
        for body in (b"one", b"two"):
            self.assertEqual(self.ask(f"/api/convert?{q}", body)[0].status, 200)
        self.assertEqual([j["song"] for j in self.wait()], ["song", "song-2"])
        self.assertEqual(got, [("මල්", b"one"), ("මල්", b"two")])
        self.assertIn("title: මල්\nartist: A\ncover: B title: no\nbackground: ", self.studio.sheets.read("song")[0])
        self.assertEqual(os.listdir(self.p.work), [])

    def test_adding_a_song_with_its_words(self):
        fail, got = [True], []

        def convert(_project, sheets, _runner, _progress, title, artist, source=None, link=None, song=None, **_):
            if source:
                with open(source, "rb") as fh:
                    got.append(fh.read())
            if fail[0]:
                raise Problem("No.")
            self.put(song, "x", "track.mp3")
            return song

        self.studio.convert = convert
        words = "[--:--] Verse\nD\nශ්\u200dරී ගමන\n".encode()
        ask = lambda body, **q: self.ask("/api/convert?" + urllib.parse.urlencode(q), body)  # noqa: E731
        r, data = ask(words + b"SOUND", title="a", cover="B", name="a.mp3", words=len(words))
        self.assertEqual((r.status, data["song"]), (200, "a"))
        self.assertTrue(self.studio.sheets.read("a")[0].endswith("---\n" + words.decode()))
        self.assertIn("cover: B\n", self.studio.sheets.read("a")[0])
        job = self.wait()[0]
        self.assertEqual((job["state"], job["song"]), ("failed", "a"))
        # Not twice at once, and the words outlive a failure.
        self.assertEqual(ask(b"x", song="a", name="a.mp3")[0].status, 400)
        fail[0] = False
        self.ask("/api/jobs/retry", json.dumps({"id": job["id"]}))
        self.assertEqual(self.wait()[0]["state"], "done")
        self.assertEqual(got, [b"SOUND", b"SOUND"])
        self.assertIn("ශ්\u200dරී ගමන", self.studio.sheets.read("a")[0])
        self.assertEqual(os.listdir(self.p.songs), ["a"])
        # A link has words and no file.
        r, data = ask(words, title="b", link="https://youtu.be/abcdefghijk", words=len(words))
        self.assertEqual((r.status, data["song"]), (200, "b"))
        self.wait()
        # Removed after failing: the sheet can be given a track later.
        self.put("c", "title: Sea\n---\n[--:--]\none\n")
        self.assertEqual(ask(b"x", song="c", name="c.mp3")[1]["song"], "c")
        self.assertEqual(self.wait()[-1]["title"], "Sea")

    def test_refuses_bad_words(self):
        q = {"title": "a", "name": "a.mp3"}
        for body, size, status in ((b"\xff\xfeabc", 3, 400), (b"a\0bc", 3, 400), (b"abc", 3, 400), (b"abc", 9, 400),
                                   (b"abc", 256 * 1024 + 1, 413)):
            r, _ = self.ask("/api/convert?" + urllib.parse.urlencode({**q, "words": size}), body)
            self.assertEqual(r.status, status, (body, size))
        self.assertEqual(os.listdir(self.p.songs), [])
        self.assertFalse(os.path.isdir(self.p.work) and os.listdir(self.p.work))

    def test_explains_what_is_wrong_with_a_song(self):
        for q, says in (({"name": "a.mp3"}, "name"), ({"title": "a", "name": "a.exe"}, "song file"),
                        ({"title": "a", "link": "https://example.com"}, "YouTube")):
            r, data = self.ask("/api/convert?" + urllib.parse.urlencode(q), b"x")
            self.assertEqual(r.status, 400)
            self.assertIn(says, data["error"])

    def test_seeking(self):
        self.put("a", "---\n")
        self.put("a", "0123456789", "track.mp3")
        for ask, status, data in (("bytes=2-4", 206, b"234"), ("bytes=-3", 206, b"789"), ("bytes=8-", 206, b"89"),
                                  ("bytes=99-", 416, b""), (None, 200, b"0123456789")):
            r, body = self.ask("/api/track?id=a", Range=ask)
            self.assertEqual((r.status, body), (status, data), ask)

    def test_deleting_a_song(self):
        gone = []

        def trash(cmd, **_):
            gone.append(cmd[-1])
            os.rename(cmd[-1], os.path.join(self.p.root, "trash"))

        ask = lambda song: self.ask("/api/song/delete", json.dumps({"id": song}))  # noqa: E731
        for song in ("a", "b"):
            self.put(song, "title: Sea\n---\n[0:01]\none\n")
        self.put("a", "x", "vocals.mp3")
        with mock.patch("backend.services.project.subprocess.run", trash):
            for bad in ("", "nope", "..", "../songs/a", "a/..", "."):
                self.assertIn(ask(bad)[0].status, (400, 404), bad)
            self.assertEqual(self.ask("/api/song/delete", json.dumps({"id": "a"}), Origin="https://evil.example")[0].status, 403)
            # Not while something is still using it.
            go = threading.Event()
            self.studio.find_times = lambda *_: go.wait(5) and []
            self.ask("/api/timing", json.dumps({"id": "a", "lines": [{"lyric": "one"}]}))
            r, data = ask("a")
            self.assertEqual(r.status, 400)
            self.assertIn("still being worked on", data["error"])
            self.assertEqual(gone, [])
            go.set()
            self.wait()
            self.assertEqual(ask("a")[0].status, 200)
        self.assertEqual(gone, [os.path.join(self.p.songs, "a")])
        self.assertEqual(sorted(os.listdir(os.path.join(self.p.root, "trash"))), ["vocals.mp3", "words.txt"])
        state = self.ask("/api/state")[1]
        self.assertEqual(([x["id"] for x in state["songs"]], state["jobs"]), (["b"], []))
        # If the Trash won't take it, it's left where it was.
        with mock.patch("backend.services.project.subprocess.run", side_effect=OSError):
            self.assertEqual(ask("b")[0].status, 400)
        self.assertEqual(os.listdir(os.path.join(self.p.songs, "b")), ["words.txt"])

    def test_auto_timing(self):
        ask = lambda **q: self.ask("/api/timing", json.dumps(q))  # noqa: E731
        lines = [{"lyric": "one", "t": None, "section": "Verse"}, {"lyric": "two", "t": True}, {"lyric": "", "t": 4}]
        self.put("a", "title: Sea\n---\n[--:--]\none\n")
        self.assertEqual(ask(id="a", lines=lines)[0].status, 404)        # no singer to listen to
        self.assertFalse(self.ask("/api/song?id=a")[1]["voice"])
        self.put("a", "x", "vocals.mp3")
        self.assertTrue(self.ask("/api/song?id=a")[1]["voice"])
        for bad in (None, "x", [1], [], [{"lyric": " "}]):
            self.assertEqual(ask(id="a", lines=bad)[0].status, 400, bad)
        self.assertEqual(ask(id="nope", lines=lines)[0].status, 404)

        go, got = threading.Event(), []

        def find(_project, _sheets, _runner, _progress, song, lines):
            go.wait(5)
            got.append((song, lines))
            return [{"lyric": x["lyric"], "t": 1.5} for x in lines]

        self.studio.find_times = find
        before = self.studio.sheets.read("a")
        self.assertEqual(ask(id="a", lines=lines, every=True)[0].status, 200)
        self.assertEqual(ask(id="a", lines=lines)[0].status, 400)        # not twice at once
        go.set()
        job = self.wait()[0]
        self.assertEqual((job["kind"], job["title"], job["song"], job["every"]), ("timing", "Sea", "a", True))
        self.assertEqual(job["times"][0], {"lyric": "one", "t": 1.5})
        self.assertEqual(got, [("a", [{"lyric": "one", "t": None, "section": "Verse"}, {"lyric": "two", "t": None, "section": ""},
                                       {"lyric": "", "t": 4.0, "section": ""}])])
        self.assertEqual(self.studio.sheets.read("a"), before)

    def test_a_picture_never_replaces_another(self):
        names = [self.ask("/api/background?name=../a.png", b)[1]["name"] for b in (b"1", b"2")]
        self.assertEqual(names, ["a.png", "a-2.png"])


if __name__ == "__main__":
    unittest.main()
