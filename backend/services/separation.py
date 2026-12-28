"""Vocal separation: a song in, a karaoke track in audio/ out.

    ./backend/separate_vocals.sh https://youtu.be/VIDEO_ID
    ./backend/separate_vocals.sh path/to/song.mp3
    ./backend/separate_vocals.sh --best path/to/song.mp3     # slower, cleaner model

Never replaces a file in audio/: a second "Song" becomes "Song 2".
"""

import argparse
import os
import re
import shutil
import signal
import sys

from . import downloads
from .problems import Problem
from .project import Project, file_name
from .runner import Runner

ENDINGS = {
    "instrumental": " - instrumental.mp3",
    "vocals": " - vocals only.mp3",
    "original": " - original.mp3",
    "wav": " - instrumental.wav",
}


class Bars:
    """Turns Demucs's progress bars into one number. The best model is several
    models in a row, each with a bar of its own."""

    def __init__(self):
        self.count, self.finished, self.last = 1, 0, 0.0

    def read(self, line):
        if m := re.search(r"bag of (\d+) models", line):
            self.count = int(m.group(1))
        elif m := re.search(r"(\d+(?:\.\d+)?)%\|.*seconds/s", line):  # not a model downloading
            part = min(float(m.group(1)) / 100, 1.0)
            if part < self.last - 0.5:
                self.finished = min(self.finished + 1, self.count - 1)
            self.last = part
        return (self.finished + self.last) / self.count


def separate(project, source, name, folder, runner, progress=lambda phase, part: None,
             best=False, keep=False, wav=False):
    """Make the karaoke track for `source`, working in `folder`.
    `keep` means it has no vocals already. Returns the new file's name in audio/."""
    progress("Reading the song", 0.0)
    song = os.path.join(folder, "song.wav")
    if runner.run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-i", os.path.abspath(source),
                   "-vn", "-ac", "2", "-ar", "44100", song]) or not os.path.isfile(song):
        _check_space(runner)
        raise Problem("That file has no sound we can read. Try an MP3, M4A or WAV.", "unreadable")

    name = file_name(name)
    made = {}

    def mp3(kind, wav_file, title):
        out = os.path.join(folder, f"{kind}.mp3")
        if runner.run(["ffmpeg", "-nostdin", "-y", "-loglevel", "error", "-i", wav_file,
                       "-codec:a", "libmp3lame", "-b:a", "320k", "-metadata", f"title={title}", out]):
            _check_space(runner)
            raise Problem("Saving the track didn't work. Try again.")
        made[kind] = out

    if keep:
        progress("Saving the track", 1.0)
        mp3("instrumental", song, name)
    else:
        progress("Removing the vocals", 0.0)
        model = "htdemucs_ft" if best else "htdemucs"
        bars = Bars()
        stems = os.path.join(folder, "stems")

        def follow(line):
            part = bars.read(line)
            # Each model is fetched once, the first time it's used.
            fetching = "%|" in line and "seconds/s" not in line
            progress("Downloading the vocal remover, first time only" if fetching else "Removing the vocals", part)

        if runner.run([sys.executable, "-m", "demucs", "--two-stems=vocals", "-n", model,
                       "--device", _device(runner), "-o", stems, song],
                      follow):
            _check_space(runner)
            raise Problem("Removing the vocals didn't work. Try again.")
        progress("Saving the track", 1.0)
        no_vocals = os.path.join(stems, model, "song", "no_vocals.wav")
        mp3("instrumental", no_vocals, f"{name} (Instrumental)")
        mp3("vocals", os.path.join(stems, model, "song", "vocals.wav"), f"{name} (Vocals)")
        mp3("original", song, name)
        if wav:
            made["wav"] = no_vocals
    return _place(project.audio, name, made)


def _place(audio, name, made):
    """Move the finished files into audio/ under a name nothing there has."""
    os.makedirs(audio, exist_ok=True)
    n = 1
    while True:
        base = os.path.join(audio, name if n == 1 else f"{name} {n}")
        n += 1
        if any(os.path.exists(base + end) for end in ENDINGS.values()):
            continue
        try:
            # A link fails if the name is taken, where a move would replace it.
            os.link(made["instrumental"], base + ENDINGS["instrumental"])
        except FileExistsError:
            continue
        for kind in made.keys() - {"instrumental"}:
            os.link(made[kind], base + ENDINGS[kind])
        return os.path.basename(base) + ENDINGS["instrumental"]


def _check_space(runner):
    if "No space left" in runner.log:
        raise Problem("This Mac is out of space. Free some up, then try again.")


def _device(runner):
    """The Mac's graphics chip if it can be used. Asked in another process, so
    the server doesn't have to hold PyTorch in memory."""
    code = runner.run([sys.executable, "-c", "import demucs, sys, torch; "
                       "sys.exit(0 if torch.backends.mps.is_available() else 3)"])
    if code not in (0, 3):
        raise Problem("Vocal removal isn't set up. Run ./backend/setup.sh, then try again.")
    return "cpu" if code else "mps"


def main():
    ap = argparse.ArgumentParser(prog="separate_vocals.sh", description="Strip the vocals from a song.")
    ap.add_argument("source", help="a link or an audio file")
    ap.add_argument("--best", action="store_true", help="slower, cleaner model")
    ap.add_argument("--name", default="", help="what to call it in audio/")
    args = ap.parse_args()

    project = Project()
    folder = project.work_folder()
    runner = Runner(project.root, echo=True)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    phase = [""]

    def progress(now, _part):
        if now != phase[0]:
            phase[0] = now
            print(f"==> {now}", flush=True)

    try:
        source, title = args.source, os.path.splitext(os.path.basename(args.source))[0]
        if re.match(r"https?://", source):
            source, title = downloads.fetch(source, folder, runner, progress)
        elif not os.path.isfile(source):
            sys.exit(f"No such file: {source}")
        made = separate(project, source, args.name or title, folder, runner, progress,
                        best=args.best, wav=True)
        print(f"\nDone: audio/{made}")
    except Problem as exc:
        sys.exit(str(exc))
    except KeyboardInterrupt:
        sys.exit(130)
    finally:
        shutil.rmtree(folder, ignore_errors=True)


if __name__ == "__main__":
    main()
