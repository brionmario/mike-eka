"""Every address the studio answers. Each one checks what it was sent, hands
the work to a service, and sends back the result."""

import math
import os
import re
import shutil

from ..services import conversion, downloads, subtitles, videos
from ..services.jobs import Jobs
from ..services.problems import Problem
from ..services.project import IMAGE_EXT, file_name, new_file, safe_join
from ..services.sheets import Sheets, count, header, one_line

AUDIO_EXT = (".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".aif",
             ".aiff", ".mp4", ".mov", ".webm")
MAX_SONG = 500 * 1024 * 1024
MAX_WORDS = 256 * 1024
MAX_IMAGE = 25 * 1024 * 1024


class Studio:
    """What the routes share."""

    def __init__(self, project, dashboard=""):
        self.project = project
        self.sheets = Sheets(project)
        self.jobs = Jobs(project.root)
        self.dashboard = dashboard
        self.convert = conversion.convert


# ---------------------------------------------------------------- reading


def ping(http, studio, _q):
    http.send_json({"studio": True, "root": studio.project.root})


def state(http, studio, _q):
    http.send_json({"dashboard": studio.dashboard, "songs": studio.sheets.all(), "jobs": studio.jobs.all(),
                    "presets": videos.presets(), "images": studio.project.images()})


def jobs(http, studio, _q):
    http.send_json({"jobs": studio.jobs.all()})


def song(http, studio, q):
    song_id = q.get("id", "")
    text, version = studio.sheets.read(song_id)
    track, wanted = studio.sheets.track(song_id, text)
    http.send_json({"id": song_id, "text": text, "version": version, "track": bool(track),
                    "wanted": wanted, "original": bool(studio.sheets.original(track))})


def track(http, studio, q):
    song_id = q.get("id", "")
    path, _ = studio.sheets.track(song_id, studio.sheets.read(song_id)[0])
    if q.get("which") == "original":
        path = studio.sheets.original(path)
    if not path:
        raise Problem("This song's track is missing.", "missing")
    http.send_file(path)


def video(http, studio, q):
    http.send_file(safe_join(studio.project.videos, q.get("name", "")))


def background(http, studio, q):
    name = q.get("name", "")
    if not name.lower().endswith(IMAGE_EXT):
        raise Problem("Not found.", "missing")
    http.send_file(safe_join(studio.project.backgrounds, name))


# ---------------------------------------------------------------- changing


def add_song(http, studio, q):
    """The body is the song's words, `words` bytes long, then the song file.
    Both parts are optional: a link has no file. `song` names a sheet that's
    still waiting for its track, instead of starting a new one."""
    title, artist = one_line(q.get("title")), one_line(q.get("artist"))
    cover = one_line(q.get("cover"))
    waiting = q.get("song")
    if waiting:
        text, _ = studio.sheets.read(waiting)
        if studio.sheets.track(waiting, text)[0]:
            raise Problem("That song already has its track.")
        if studio.jobs.converting(waiting):
            raise Problem("That song is already in the queue.")
        title = header(text).get("title") or waiting
    if not title:
        raise Problem("Give the song a name.")
    size = int(q["words"]) if re.fullmatch(r"\d{1,9}", q.get("words", "")) else 0
    if size > MAX_WORDS:
        raise Problem("Those words are too long for one song.", "too-big")
    source = {}
    folder = None
    words = ""
    if q.get("link"):
        source["link"] = downloads.youtube_link(q["link"])
        if size:
            words = http.text_body(min(size, http.body_length(MAX_WORDS, "Those words are too long for one song.")))
    else:
        ext = os.path.splitext(q.get("name", ""))[1].lower()
        if ext not in AUDIO_EXT:
            raise Problem("Choose a song file, like an MP3, M4A or WAV.")
        n = http.body_length(MAX_SONG + size, "That file is over 500 MB. Choose a smaller one.") - size
        if n <= 0:
            raise Problem("That file is empty.")
        if size:
            words = http.text_body(size)
        folder = studio.project.work_folder()
        source["source"] = os.path.join(folder, "upload" + ext)
        try:
            http.save_body(source["source"], n)
        except BaseException:
            shutil.rmtree(folder, ignore_errors=True)
            raise
    options = {"best": q.get("best") == "1", "keep": q.get("keep") == "1"}
    # Words are saved now, so they're there while it converts, whatever happens.
    if words.strip() and not waiting:
        waiting = studio.sheets.create(title, artist, words=words, cover=cover)
    if waiting:
        options["song"] = waiting

    def work(runner, progress):
        return {"song": studio.convert(studio.project, studio.sheets, runner, progress,
                                       title=title, artist=artist, cover=cover, **source, **options)}

    http.send_json({"job": studio.jobs.add("convert", title, work, song=waiting, folder=folder), "song": waiting})


def save_song(http, studio, _q):
    data = http.json_body()
    http.send_json({"version": studio.sheets.save(str(data.get("id", "")), data.get("text"), data.get("version"))})


def make_video(http, studio, _q):
    data = http.json_body()
    song_id = str(data.get("id", ""))
    text, _ = studio.sheets.read(song_id)
    if not count(text)["timed"]:
        raise Problem("Time at least one line first.")
    preview = 15 if data.get("preview") else None
    up_next = data.get("upNext") is not False

    def work(runner, progress):
        return {"output": videos.make(studio.project, studio.sheets, runner, progress, song_id, preview, up_next)}

    http.send_json({"job": studio.jobs.add("video", header(text).get("title") or song_id, work, song=song_id)})


def add_background(http, studio, q):
    stem, ext = os.path.splitext(os.path.basename(q.get("name", "")))
    if ext.lower() not in IMAGE_EXT:
        raise Problem("Choose a JPG, PNG or WebP picture.")
    n = http.body_length(MAX_IMAGE, "That picture is over 25 MB. Choose a smaller one.")
    path = new_file(studio.project.backgrounds, file_name(stem), ext.lower())
    try:
        http.save_body(path, n)
    except BaseException:
        os.unlink(path)
        raise
    http.send_json({"name": os.path.basename(path)})


def read_subtitles(http, _studio, q):
    """Only reads the file. The page puts the lines in the open song, where
    they can be undone, and saves them like any other change."""
    n = http.body_length(subtitles.MAX_FILE, "That subtitle file is over 1 MB. Choose a smaller one.")
    http.send_json({"lines": subtitles.read(q.get("name", ""), http.rfile.read(n))})


def write_subtitles(http, _studio, _q):
    data = http.json_body()
    lines, length = data.get("lines"), data.get("length")

    def seconds(x):
        return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) and x >= 0

    if (not isinstance(lines, list) or not (length is None or seconds(length))
            or not all(isinstance(x, dict) and isinstance(x.get("lyric"), str)
                       and (x.get("t") is None or seconds(x["t"])) for x in lines)):
        raise Problem("That didn't make sense.")
    made = subtitles.to_srt([{"t": x.get("t"), "lyric": x["lyric"]} for x in lines], length)
    if not made["captions"]:
        raise Problem("Time at least one line with words first.")
    http.send_json(made)


def retry_job(http, studio, _q):
    studio.jobs.retry(str(http.json_body().get("id", "")))
    http.send_json({"ok": True})


def dismiss_job(http, studio, _q):
    studio.jobs.dismiss(str(http.json_body().get("id", "")))
    http.send_json({"ok": True})


ROUTES = {
    "GET": {
        "/api/ping": ping, "/api/state": state, "/api/jobs": jobs,
        "/api/song": song, "/api/track": track, "/api/video": video, "/api/background": background,
    },
    "POST": {
        "/api/convert": add_song, "/api/song": save_song, "/api/video": make_video,
        "/api/background": add_background,
        "/api/subtitles/read": read_subtitles, "/api/subtitles/write": write_subtitles,
        "/api/jobs/retry": retry_job, "/api/jobs/dismiss": dismiss_job,
    },
}
