"""Making a video of a finished song, with renderer.py."""

import os
import re
import shutil
import sys

from .problems import Problem
from .sheets import count


def presets():
    """The renderer's own background table, so there's only one."""
    try:
        from .renderer import BG_PRESETS
    except (ImportError, SystemExit):
        return {}
    return {k: ["#%02x%02x%02x" % c for c in v] for k, v in BG_PRESETS.items()}


def make(project, sheets, runner, progress, song, preview=None, up_next=True):
    """Returns the file's name in videos/."""
    text, _ = sheets.read(song)
    track, _ = sheets.track(song, text)
    if not count(text)["timed"]:
        raise Problem("Time at least one line first.")
    if not track:
        raise Problem("This song's track is missing, so there's nothing to play in the video.", "missing")
    progress("Making the video", 0.0)

    def on_line(line):
        if m := re.search(r"([\d.]+)s\s*/\s*([\d.]+)s", line):
            progress("Making the video", float(m.group(1)) / (float(m.group(2)) or 1))
        elif "Encoding" in line:
            progress("Making the video", 0.98)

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
            raise Problem("The video didn't work. Try again.")
        os.makedirs(project.videos, exist_ok=True)
        os.replace(out, os.path.join(project.videos, name))
        return name
    finally:
        shutil.rmtree(folder, ignore_errors=True)
