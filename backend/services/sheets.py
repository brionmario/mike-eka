"""Song sheets: finding, reading, naming and saving them.

The words themselves are read by frontend/packages/shared/sheet.js and
written by frontend/apps/studio/lib/words.js. This only needs the header and a count."""

import hashlib
import os
import re
import threading

from .problems import Problem
from .project import new_file, safe_join, write_file

STAMP = re.compile(r"^\s*\[([0-9:.]+|--:--)\]")


def header(text):
    head, sep, _ = text.replace("\r\n", "\n").partition("\n---")
    meta = {}
    for line in head.split("\n") if sep else []:
        key, colon, val = line.strip().partition(":")
        if colon and key and not key.startswith("#"):
            meta[key.strip().lower()] = val.strip()
    return meta


def count(text):
    """How many lines have words or chords, and how many of those have a time."""
    text = text.replace("\r\n", "\n")
    body = text.partition("\n---")[2] or text
    words = timed = 0
    stamp, empty = None, False
    for line in body.split("\n"):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if m := STAMP.match(line):
            stamp, empty = m.group(1), True
        elif empty:
            empty = False
            words += 1
            timed += stamp != "--:--"
    return {"words": words, "timed": timed}


def with_track(text, track):
    """The sheet with its `audio:` line set. Everything else stays as it was."""
    head, sep, body = text.partition("\n---")
    lines = head.split("\n") if sep else []
    new = f"audio: ../audio/{track}" + ("\r" if lines and lines[0].endswith("\r") else "")
    at = [i for i, line in enumerate(lines) if line.partition(":")[0].strip().lower() == "audio"]
    if at:
        lines[at[0]] = new
    else:
        names = [line.partition(":")[0].strip().lower() for line in lines]
        lines.insert(max([names.index(n) + 1 for n in ("title", "artist", "cover") if n in names], default=0), new)
    return "\n".join(lines) + "\n---" + (body if sep else "\n" + text)


def version(text):
    """Changes when the sheet does, except for its track: a conversion can
    finish, and fill that in, while someone is editing the words."""
    head, sep, body = text.partition("\n---")
    if sep:
        head = "\n".join(x for x in head.split("\n") if x.partition(":")[0].strip().lower() != "audio")
    return hashlib.sha256((head + sep + body).encode()).hexdigest()[:20]


def slug(title):
    """The party site uses this in links, so keep it to plain letters.
    A title with none (all Sinhala, say) becomes "song"."""
    return re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:60].strip("-") or "song"


def one_line(text, limit=120):
    return " ".join(str(text or "").split())[:limit]


class Sheets:
    def __init__(self, project):
        self.p = project
        self.saving = threading.Lock()

    def path(self, song):
        path = safe_join(self.p.songs, f"{song}.txt")
        if song.startswith("_") or not os.path.isfile(path):
            raise Problem("That song isn't here any more.", "missing")
        return path

    def read(self, song):
        """The text, and a version to hand back when saving."""
        path = self.path(song)
        with open(path, encoding="utf-8", newline="") as fh:
            text = fh.read()
        return text, version(text)

    def save(self, song, text, was):
        path = self.path(song)
        if not isinstance(text, str) or not text.strip():
            raise Problem("There's nothing to save.")
        with self.saving:
            now, current = self.read(song)
            # A page opened before versions worked this way sends the file's time.
            if was not in (current, str(os.stat(path).st_mtime_ns)):
                raise Problem("This song was changed somewhere else. Reload the page to get that "
                              "version. Copy anything you want to keep first.", "conflict")
            # The page may have opened this before its track was ready.
            track = header(now).get("audio")
            if track and header(text).get("audio") != track:
                text = with_track(text, os.path.basename(track))
            write_file(path, text)
            return version(text)

    def set_track(self, song, track):
        with self.saving:
            text, _ = self.read(song)
            write_file(self.path(song), with_track(text, track))

    def create(self, title, artist, track=None, words="", cover=""):
        """A new sheet. Never replaces one. Returns its id. `words` is the part
        below the header, and can't reach into it."""
        title = one_line(title)
        cover = one_line(cover)
        path = new_file(self.p.songs, slug(title), ".txt")
        write_file(path, f"title: {title}\nartist: {one_line(artist)}\n"
                         + (f"cover: {cover}\n" if cover else "")
                         + (f"audio: ../audio/{track}\n" if track else "")
                         + f"background: dusk\n---\n{words}")
        return os.path.basename(path)[:-4]

    def track(self, song, text):
        """This song's own track: (path or None, the name the sheet asks for).
        Never falls back to another song's."""
        wanted = os.path.basename(header(text).get("audio", ""))
        if wanted and os.path.isfile(os.path.join(self.p.audio, wanted)):
            return os.path.join(self.p.audio, wanted), wanted
        path = os.path.join(self.p.published, f"{song}.mp3")
        return (path if os.path.isfile(path) else None), wanted

    def original(self, track):
        """The version with the singer, if the conversion kept one."""
        if track and track.endswith(" - instrumental.mp3"):
            path = track[: -len("instrumental.mp3")] + "original.mp3"
            if os.path.isfile(path):
                return path
        return None

    def all(self):
        out = []
        for name in sorted(os.listdir(self.p.songs)) if os.path.isdir(self.p.songs) else []:
            if not name.endswith(".txt") or name.startswith(("_", ".")):
                continue
            song = name[:-4]
            try:
                text, _ = self.read(song)
            except (OSError, UnicodeDecodeError, Problem):
                continue
            meta = header(text)
            out.append({"id": song, "title": meta.get("title") or song, "artist": meta.get("artist", ""), "cover": meta.get("cover", ""),
                        "track": bool(self.track(song, text)[0]), **count(text)})
        return out
