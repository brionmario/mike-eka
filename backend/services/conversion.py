"""A whole conversion: get the song, take the vocals out, start its sheet."""

import shutil

from . import downloads, separation
from .problems import Problem


def convert(project, sheets, runner, progress, *, title, artist, link=None, source=None,
            cover="", best=False, keep=False, song=None):
    """Give it a link or a file. Returns the song's id. `song` is a sheet that's
    waiting for its track; without one, a new sheet is started."""
    folder = project.work_folder()
    try:
        if link:
            source, _ = downloads.fetch(link, folder, runner, progress)
        track = separation.separate(project, source, title, folder, runner, progress, best=best, keep=keep)
        if song:
            try:
                sheets.set_track(song, track)
                return song
            except Problem:  # its sheet was deleted meanwhile
                pass
        return sheets.create(title, artist, track, cover=cover)
    finally:
        shutil.rmtree(folder, ignore_errors=True)
