"""The folders everything lives in, and safe ways to name and write files."""

import os
import re
import shutil
import subprocess
import tempfile
import time

from .problems import Problem

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
IMAGE_EXT = (".jpg", ".jpeg", ".png", ".webp")


class Project:
    """Tests point it at a temporary folder."""

    def __init__(self, root=ROOT):
        self.root = root
        self.songs = os.path.join(root, "songs")
        self.videos = os.path.join(root, "videos")
        self.backgrounds = os.path.join(root, "backgrounds")
        self.work = os.path.join(root, "backend", ".work")

    def work_folder(self):
        """A new folder for one job, so two can never touch each other's files."""
        os.makedirs(self.work, exist_ok=True)
        return tempfile.mkdtemp(prefix="job-", dir=self.work)

    def clear_old_work(self):
        """Folders a crash left behind. A day old, so nothing still in use."""
        for name in os.listdir(self.work) if os.path.isdir(self.work) else []:
            path = os.path.join(self.work, name)
            if name.startswith("job-") and time.time() - os.path.getmtime(path) > 86400:
                shutil.rmtree(path, ignore_errors=True)

    def images(self):
        if not os.path.isdir(self.backgrounds):
            return []
        return sorted(f for f in os.listdir(self.backgrounds)
                      if f.lower().endswith(IMAGE_EXT) and not f.startswith("."))


def safe_join(base, name):
    """Join and confirm the result is a file directly inside base."""
    if not name or name != os.path.basename(name) or name.startswith(".") or "\0" in name:
        raise Problem("That file name can't be used.")
    return os.path.join(base, name)


def file_name(title):
    """A title as a file name, short enough for the disk in any script."""
    name = re.sub(r"[/:\\\x00-\x1f\x7f]", " ", title)
    name = " ".join(name.split()).lstrip(". ")
    return name.encode()[:170].decode(errors="ignore").strip() or "song"


def new_file(folder, stem, ext):
    """Create an empty file under a name nobody has, and return its path."""
    os.makedirs(folder, exist_ok=True)
    n = 1
    while True:
        path = os.path.join(folder, f"{stem}{'' if n == 1 else f'-{n}'}{ext}")
        try:
            os.close(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644))
            return path
        except FileExistsError:
            n += 1


def new_folder(folder, name):
    """Make a folder under a name nobody has, and return its path."""
    os.makedirs(folder, exist_ok=True)
    n = 1
    while True:
        path = os.path.join(folder, f"{name}{'' if n == 1 else f'-{n}'}")
        try:
            os.mkdir(path)
            return path
        except FileExistsError:
            n += 1


def to_trash(path):
    """The Mac's Trash, so it can be put back. Never deletes it outright."""
    try:
        subprocess.run(["/usr/bin/trash", path], check=True, capture_output=True, timeout=60)
    except (OSError, subprocess.SubprocessError):
        pass
    if os.path.lexists(path):
        raise Problem("That couldn't be moved to the Trash, so nothing was deleted.")


def write_file(path, text):
    """All or nothing, so a crash can't leave half a file."""
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".saving-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as fh:
            fh.write(text)
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        os.unlink(tmp)
        raise
