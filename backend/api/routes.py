"""Every address the studio answers. Each one checks what it was sent, hands
the work to a service, and sends back the result."""

import os
import re
import shutil

from ..services import conversion, downloads, timing, videos
from ..services.jobs import Jobs
from ..services.problems import Problem
from ..services.project import IMAGE_EXT, file_name, new_file, safe_join
from ..services.sheets import Sheets, count, header, one_line

AUDIO_EXT = (".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".aif",
             ".aiff", ".mp4", ".mov", ".webm")
MAX_SONG = 500 * 1024 * 1024
MAX_WORDS = 256 * 1024
MAX_IMAGE = 25 * 1024 * 1024
MAX_LINES = 1000


class Studio:
    """What the routes share."""

    def __init__(self, project, dashboard=""):
        self.project = project
        self.sheets = Sheets(project)
        self.jobs = Jobs(project.root)
        self.dashboard = dashboard
        self.convert = conversion.convert
        self.find_times = timing.find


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
    http.send_json({"id": song_id, "text": text, "version": version, "track": bool(studio.sheets.track(song_id)),
                    "original": bool(studio.sheets.original(song_id)), "voice": bool(studio.sheets.voice(song_id))})


def track(http, studio, q):
    song_id = q.get("id", "")
    find = studio.sheets.original if q.get("which") == "original" else studio.sheets.track
    path = find(song_id)
    if not path:
        raise Problem("This song's track is missing.", "missing")
    http.send_file(path)


def video(http, studio, q):
    http.send_file(safe_join(studio.project.videos, q.get("name", "")))


def frame(http, studio, q):
    http.send_bytes("image/jpeg", videos.frame(studio.project, studio.sheets, q.get("id", ""),
                                               q.get("look", ""), q.get("background", "")))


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
        if studio.sheets.track(waiting):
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


def delete_song(http, studio, _q):
    song_id = str(http.json_body().get("id", ""))
    studio.sheets.path(song_id)     # says so if there's no such song
    if studio.jobs.busy(None, song_id):
        raise Problem("This song is still being worked on. Wait for that to finish, or cancel it, then delete it.")
    studio.sheets.delete(song_id)
    for job in studio.jobs.all():
        if job["song"] == song_id:
            studio.jobs.dismiss(job["id"])
    http.send_json({"ok": True})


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


def time_song(http, studio, _q):
    """Finds when each line is sung. The sheet isn't touched: the job ends with
    the times, and the studio puts them in, so they can be undone."""
    data = http.json_body()
    song_id = str(data.get("id", ""))
    text, _ = studio.sheets.read(song_id)
    lines = data.get("lines")
    if not isinstance(lines, list) or len(lines) > MAX_LINES or not all(isinstance(x, dict) for x in lines):
        raise Problem("Those words couldn't be read.")
    lines = [{"lyric": str(x.get("lyric") or "")[:1000], "t": seconds(x.get("t")),
              "section": one_line(x.get("section"))} for x in lines]
    if not any(x["lyric"].strip() for x in lines):
        raise Problem("Add some words first.")
    if not studio.sheets.voice(song_id):
        raise Problem("Auto timing listens to the singer alone, and this song doesn’t have that recording.", "missing")
    if studio.jobs.busy("timing", song_id):
        raise Problem("This song is already being timed.")

    def work(runner, progress):
        return {"every": bool(data.get("every")),
                "times": studio.find_times(studio.project, studio.sheets, runner, progress, song_id, lines)}

    http.send_json({"job": studio.jobs.add("timing", header(text).get("title") or song_id, work, song=song_id)})


def seconds(t):
    return float(t) if isinstance(t, (int, float)) and not isinstance(t, bool) and 0 <= t < 86400 else None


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


def retry_job(http, studio, _q):
    studio.jobs.retry(str(http.json_body().get("id", "")))
    http.send_json({"ok": True})


def dismiss_job(http, studio, _q):
    studio.jobs.dismiss(str(http.json_body().get("id", "")))
    http.send_json({"ok": True})


ROUTES = {
    "GET": {
        "/api/ping": ping, "/api/state": state, "/api/jobs": jobs,
        "/api/song": song, "/api/track": track, "/api/video": video, "/api/frame": frame,
        "/api/background": background,
    },
    "POST": {
        "/api/convert": add_song, "/api/song": save_song, "/api/song/delete": delete_song, "/api/video": make_video,
        "/api/timing": time_song,
        "/api/background": add_background,
        "/api/jobs/retry": retry_job, "/api/jobs/dismiss": dismiss_job,
    },
}
