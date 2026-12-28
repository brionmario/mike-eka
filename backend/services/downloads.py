"""Fetching a song's audio from a link."""

import os
import re
import sys

from .problems import Problem

YOUTUBE = re.compile(
    r"^(?:https?://)?(?:www\.|m\.|music\.)?(?:youtu\.be/|youtube\.com/"
    r"(?:watch\?(?:[^#\s]*&)?v=|shorts/|live/|embed/))([\w-]{11})(?![\w-])", re.A)


def youtube_link(text):
    """The plain address of the one video a link points to."""
    m = YOUTUBE.match((text or "").strip())
    if not m:
        raise Problem("That's not a link to a YouTube video. Copy it from the video's Share button.")
    return f"https://www.youtube.com/watch?v={m.group(1)}"


OWN_FILE = "You can also use a file you already have."

# What yt-dlp's last ERROR line says, and what that means. The first match wins.
REASONS = [(re.compile(pattern, re.I), message) for pattern, message in (
    (r"private video|video is private|members.only|join this channel|confirm your age|age.restricted|"
     r"requires payment|purchase|rent this|available to music premium|"
     r"(?:in|from) your (?:country|location)|blocked it",
     f"That video is private or restricted, so it can't be used here. Try another video. {OWN_FILE}"),
    (r"getaddrinfo|failed to resolve|name or service not known|nodename nor servname|network is (?:unreachable|down)|"
     r"no route to host|temporary failure in name|internet connection appears",
     f"There's no internet connection. Check it, then try again. {OWN_FILE}"),
    (r"video (?:is )?(?:unavailable|not available)|has been removed|no longer available|does not exist|"
     r"account .*terminated|incomplete youtube id|is not a valid url|unsupported url|http error 404|"
     r"premieres in|live event will begin",
     f"That video isn't available. Open the link to check it, or try another one. {OWN_FILE}"),
)]
MISSING = re.compile(r"no module named '?yt_dlp", re.I)
OUTDATED = re.compile(r"challenge solving failed|signature solving failed|error solving \d+ challenge|"
                      r"no supported javascript runtime|challenge solver .*(?:missing|not found|outdated)|"
                      r"unable to extract", re.I)
REFUSED = re.compile(r"http error (?:403|429)|not a bot|too many requests|rate.limit", re.I)


def explain(log):
    """What went wrong with a download, and what to do about it."""
    error = next((line for line in reversed(log.splitlines()) if line.startswith("ERROR:")), "")
    for pattern, message in REASONS:
        if pattern.search(error):
            return message
    if MISSING.search(log):
        return f"The YouTube downloader isn't installed. Run ./backend/setup.sh, then try again. {OWN_FILE}"
    # YouTube changes often, and an old downloader stops understanding it. The
    # error is then a 403, and only the warnings before it say why.
    if OUTDATED.search(log):
        return (f"The YouTube downloader is out of date. Run ./backend/setup.sh to update it, then try again. {OWN_FILE}")
    if REFUSED.search(error):
        return f"YouTube refused the download. Wait a few minutes, then try again. {OWN_FILE}"
    return f"The song didn't download. Try again in a few minutes. {OWN_FILE}"


def fetch(url, folder, runner, progress=lambda phase, part: None):
    """Download the sound at `url` into `folder`. Returns (file, title)."""
    progress("Getting the song", 0.0)

    def on_line(line):
        if m := re.search(r"\[download\]\s+(\d+(?:\.\d+)?)%", line):
            progress("Getting the song", float(m.group(1)) / 100)

    title_file = os.path.join(folder, "title.txt")
    code = runner.run(
        # YouTube needs a JavaScript runtime. Deno is used if it's there, and
        # this lets Node stand in for it. yt-dlp checks their versions itself.
        [sys.executable, "-m", "yt_dlp", "--js-runtimes", "node", "--color", "never", "--no-playlist", "--newline", "-f", "bestaudio/best",
         "--print-to-file", "%(title)s", title_file,
         "-o", os.path.join(folder, "download.%(ext)s"), "--", url], on_line)
    files = [f for f in os.listdir(folder) if f.startswith("download.") and not f.endswith(".part")]
    if code or not files:
        raise Problem(explain(runner.log), "download")
    title = ""
    if os.path.isfile(title_file):
        with open(title_file, encoding="utf-8") as fh:
            title = fh.readline().strip()
    return os.path.join(folder, files[0]), title
