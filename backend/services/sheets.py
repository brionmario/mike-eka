"""The songs. Each has a folder of its own in songs/:

    words.txt      its song sheet: the words, chords and times
    track.mp3      the karaoke track
    original.mp3   with the singer, and vocals.mp3 the singer alone
    song.json      what the party site needs to publish it, if it's published

The words themselves are read by frontend/packages/shared/sheet.js and
written by frontend/apps/studio/lib/words.js. This only needs the header and a count."""

import hashlib
import os
import re
import threading

from .problems import Problem
from .project import new_folder, safe_join, to_trash, write_file

WORDS = "words.txt"
TRACK = "track.mp3"
ORIGINAL = "original.mp3"
VOICE = "vocals.mp3"

STAMP = re.compile(r"^\s*\[([0-9:.]+|--:--)(?:\s+[0-9.]+x)?\]")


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


def version(text):
    return hashlib.sha256(text.encode()).hexdigest()[:20]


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
        path = os.path.join(safe_join(self.p.songs, song), WORDS)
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
            write_file(path, text)
            return version(text)

    def add_track(self, song, made):
        """Move the files a conversion made into the song's folder. `made` is
        {"track.mp3": path, ...}. Never replaces a track."""
        folder = os.path.dirname(self.path(song))
        try:
            # A link fails if the name is taken, where a move would replace it.
            os.link(made[TRACK], os.path.join(folder, TRACK))
        except FileExistsError:
            raise Problem("That song already has its track.") from None
        for name in made.keys() - {TRACK}:
            os.replace(made[name], os.path.join(folder, name))

    def create(self, title, artist, words="", cover=""):
        """A new song. Never replaces one. Returns its id. `words` is the part
        below the header, and can't reach into it."""
        title = one_line(title)
        cover = one_line(cover)
        folder = new_folder(self.p.songs, slug(title))
        write_file(os.path.join(folder, WORDS), f"title: {title}\nartist: {one_line(artist)}\n"
                         + (f"cover: {cover}\n" if cover else "")
                         + f"background: mike-eka.png\n---\n{words}")
        return os.path.basename(folder)

    def delete(self, song):
        """Its whole folder goes to the Trash: words, track and recordings."""
        with self.saving:
            to_trash(os.path.dirname(self.path(song)))

    def track(self, song):
        """This song's track, or None."""
        return self._sound(song, TRACK)

    def original(self, song):
        """The version with the singer, if the conversion kept one."""
        return self._sound(song, ORIGINAL)

    def voice(self, song):
        """The singer alone, if the conversion kept that."""
        return self._sound(song, VOICE)

    def _sound(self, song, name):
        path = os.path.join(os.path.dirname(self.path(song)), name)
        return path if os.path.isfile(path) else None

    def all(self):
        out = []
        for song in sorted(os.listdir(self.p.songs)) if os.path.isdir(self.p.songs) else []:
            try:
                text, _ = self.read(song)
            except (OSError, UnicodeDecodeError, Problem):
                continue
            meta = header(text)
            out.append({"id": song, "title": meta.get("title") or song, "artist": meta.get("artist", ""), "cover": meta.get("cover", ""),
                        "track": bool(self.track(song)), **count(text)})
        return out
