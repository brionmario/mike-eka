"""A whole conversion: get the song, take the vocals out, put it in its folder."""

import shutil

from . import downloads, separation
from .problems import Problem


def convert(project, sheets, runner, progress, *, title, artist, link=None, source=None,
            cover="", best=False, keep=False, song=None):
    """Give it a link or a file. Returns the song's id. `song` is one that's
    waiting for its track; without it, a new song is started."""
    folder = project.work_folder()
    try:
        if link:
            source, _ = downloads.fetch(link, folder, runner, progress)
        made = separation.separate(source, title, folder, runner, progress, best=best, keep=keep)
        if song:
            try:
                sheets.add_track(song, made)
                return song
            except Problem:  # it was deleted, or got a track, meanwhile
                pass
        song = sheets.create(title, artist, cover=cover)
        sheets.add_track(song, made)
        return song
    finally:
        shutil.rmtree(folder, ignore_errors=True)
