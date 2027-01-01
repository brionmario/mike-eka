"""Making a video of a finished song, with renderer.py."""

import io
import os
import re
import shutil
import sys

from .problems import Problem
from .project import IMAGE_EXT, safe_join
from .sheets import count


def presets():
    """The renderer's own background table, so there's only one."""
    try:
        from .renderer import BG_PRESETS
    except (ImportError, SystemExit):
        return {}
    return {k: ["#%02x%02x%02x" % c for c in v] for k, v in BG_PRESETS.items()}


def frame(project, sheets, song, look="", background=""):
    """A picture of the movie, halfway through its first sung line, as a JPEG."""
    try:
        from . import renderer as r
    except (ImportError, SystemExit):
        raise Problem("The studio isn't set up to make movies yet.", "missing") from None
    if background and background.lower() not in r.BG_PRESETS:
        if not background.lower().endswith(IMAGE_EXT):
            raise Problem("Not found.", "missing")
        background = safe_join(project.backgrounds, background)
    if look and look not in r.LOOKS:
        raise Problem("Not found.", "missing")
    sheets.read(song)       # says so if there's no such song
    meta, blocks = r.parse_sheet(sheets.path(song))
    if not blocks:
        raise Problem("Time at least one line first.")
    movie = r.make_movie(blocks, meta, r.Fonts(), blocks[-1].start + 10, project.backgrounds, look, background)
    at = next((b for b in blocks if (b.lyric or "").strip()), blocks[0])
    img = movie.frame(at.start + r.singing_time(at.lyric or "", at.start, at.end, at.fill) / 2)
    out = io.BytesIO()
    img.resize((1280, 720)).save(out, "JPEG", quality=90)
    return out.getvalue()


def make(project, sheets, runner, progress, song, preview=None, up_next=True):
    """Returns the file's name in videos/."""
    text, _ = sheets.read(song)
    track = sheets.track(song)
    if not count(text)["timed"]:
        raise Problem("Time at least one line first.")
    if not track:
        raise Problem("This song's track is missing, so there's nothing to play in the movie.", "missing")
    progress("Making the movie", 0.0)

    def on_line(line):
        if m := re.search(r"([\d.]+)s\s*/\s*([\d.]+)s", line):
            progress("Making the movie", float(m.group(1)) / (float(m.group(2)) or 1))

    name = song + ("-preview" if preview else "") + ".mp4"
    folder = project.work_folder()
    try:
        out = os.path.join(folder, name)
        cmd = [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "renderer.py"),
               sheets.path(song), "-o", out, "-a", track]
        if preview:
            cmd += ["--preview", str(preview)]
        if not up_next:
            cmd += ["--no-up-next"]
        if runner.run(cmd, on_line) or not os.path.isfile(out):
            raise Problem("The movie didn't work. Try again.")
        os.makedirs(project.videos, exist_ok=True)
        os.replace(out, os.path.join(project.videos, name))
        return name
    finally:
        shutil.rmtree(folder, ignore_errors=True)
