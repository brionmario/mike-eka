"""Subtitle files: writing .srt, and reading .srt, .vtt and .lrc.

A line of a song here is {"t": seconds or None, "lyric": words}. A line with a
time and no words is a break. Text is only ever text: nothing in it is run,
and Sinhala is passed through untouched, joiners included."""

import html
import math
import re

from .problems import Problem

EXT = (".srt", ".vtt", ".lrc")
MAX_FILE = 1024 * 1024
MAX_LINES = 2000
MAX_LYRIC = 500

# Sheets only say when a line starts. A caption stays until the next line or
# break, but not for longer than this, so words don't sit through a solo.
LONGEST = 10.0
# A silence this long in a subtitle file becomes a break in the song.
BREAK = 5.0

CUE_TIME = r"(?:(\d{1,3}):)?(\d{1,3}):(\d{1,2})(?:[.,](\d{1,3}))?"
CUE = re.compile(rf"\s*{CUE_TIME}\s*-->\s*{CUE_TIME}(?:\s.*)?")
LRC_TIME = re.compile(r"\s*\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]")
LRC_TAG = re.compile(r"\s*\[([a-zA-Z#]+):(.*)\]\s*")
LRC_WORD_TIME = re.compile(r"<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>")
STYLING = re.compile(r"</?(?:b|i|u|s|font|c|v|lang|ruby|rt)(?:[\s.][^<>]*)?>"
                     r"|<(?:\d+:)?\d+:\d+\.\d+>|\{\\[^{}]*\}", re.I)


def _clean(text):
    """One tidy line. Joiners and vowel signs aren't spaces, so they stay."""
    text = " ".join(text.split())
    return re.sub(r"[\x00-\x1f\x7f\ufeff]", "", text).strip()


# ---------------------------------------------------------------- writing


def _stamp(seconds):
    ms = round(seconds * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"


def to_srt(lines, length=None):
    """`length` is the song's, in seconds, if known. Returns the file's text,
    and counts of the captions in it and the sung lines that couldn't be."""
    timed, untimed, late = {}, 0, 0
    for line in lines:
        lyric = _clean(line["lyric"]).replace("-->", "->")
        if line["t"] is None:
            untimed += bool(lyric)
        elif length and line["t"] >= length:
            late += bool(lyric)
        else:
            # Two lines starting together share a caption.
            timed.setdefault(line["t"], []).extend([lyric] if lyric else [])
    starts = sorted(timed)
    out = []
    for i, start in enumerate(starts):
        if not timed[start]:
            continue
        end = min(start + LONGEST, starts[i + 1] if i + 1 < len(starts) else math.inf, length or math.inf)
        out.append(f"{len(out) + 1}\n{_stamp(start)} --> {_stamp(end)}\n" + "\n".join(timed[start]) + "\n")
    return {"text": "\n".join(out), "captions": len(out), "untimed": untimed, "late": late}


# ---------------------------------------------------------------- reading


def read(name, data):
    """The lines in a subtitle file, in singing order."""
    ext = "." + name.rpartition(".")[2].lower()
    if ext not in EXT:
        raise Problem("Choose a subtitle file: .srt, .vtt or .lrc.")
    if len(data) > MAX_FILE:
        raise Problem("That subtitle file is over 1 MB. Choose a smaller one.", "too-big")
    text = _decode(data).replace("\r\n", "\n").replace("\r", "\n")
    lines = _read_lrc(text) if ext == ".lrc" else _read_cues(text)
    if not any(line["lyric"] and line["t"] is not None for line in lines):
        raise Problem("There are no timed words in that file.")
    if len(lines) > MAX_LINES:
        raise Problem(f"That file has over {MAX_LINES} lines, which is too many for one song.")
    if any(len(line["lyric"]) > MAX_LYRIC for line in lines):
        raise Problem(f"That file has a line over {MAX_LYRIC} letters long, so it doesn't look like song words.")
    return lines


def _decode(data):
    kind = "utf-16" if data[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    try:
        text = data.decode(kind)
    except UnicodeDecodeError:
        text = "\0"
    if "\0" in text:
        raise Problem("That file couldn't be read as text. Save it as UTF-8 and try again.")
    return text


def _seconds(hours, minutes, secs, fraction):
    return round(int(hours or 0) * 3600 + int(minutes) * 60 + int(secs) + float(f"0.{fraction or 0}"), 2)


def _read_cues(text):
    """.srt and .vtt: a time line, then words until a blank line."""
    vtt = text.startswith("WEBVTT")
    rows = text.split("\n")
    cues, words = [], None
    for n, row in enumerate(rows):
        if "-->" in row:
            m = CUE.fullmatch(row)
            if not m:
                raise Problem(f"The time on line {n + 1} of that file couldn't be read.")
            words = []
            cues.append((_seconds(*m.groups()[:4]), _seconds(*m.groups()[4:]), words))
        elif not row.strip():
            words = None
        elif words is not None:
            # A caption number, in a file with no blank line before it.
            if row.strip().isdigit() and words and n + 1 < len(rows) and "-->" in rows[n + 1]:
                continue
            words.append(row)

    starts = {}
    for start, end, words in cues:
        lyric = STYLING.sub("", " ".join(words))
        lyric = _clean(html.unescape(lyric) if vtt else lyric)
        if not lyric.strip("♪♫♬ "):
            lyric = ""
        # Captions that start together would hide each other, so join them.
        old = starts.get(start, ("", start))
        starts[start] = (f"{old[0]} {lyric}".strip(), max(old[1], end))

    out, quiet = [], None
    for start, (lyric, end) in sorted(starts.items()):
        if quiet is not None and start - quiet >= BREAK and out[-1]["lyric"]:
            out.append({"t": quiet, "lyric": ""})
        out.append({"t": start, "lyric": lyric})
        quiet = max(end, start, quiet or 0)
    return out


def _read_lrc(text):
    """.lrc: [mm:ss.xx]words, with several times on a line that repeats."""
    offset, found, last = 0.0, [], 0.0
    for row in text.split("\n"):
        times = []
        while m := LRC_TIME.match(row):
            times.append(_seconds(0, *m.groups()))
            row = row[m.end():]
        if not times and (tag := LRC_TAG.fullmatch(row)):
            if tag[1].lower() == "offset" and re.fullmatch(r"\s*[+-]?\d{1,7}\s*", tag[2]):
                offset = int(tag[2]) / 1000  # positive means sooner
            continue
        lyric = _clean(LRC_WORD_TIME.sub("", row))
        if times:
            last = times[-1]
            found += [(t, t, lyric) for t in times]
        elif lyric:
            found.append((last, None, lyric))  # no time of its own, so it stays put, untimed
    found.sort(key=lambda x: x[0])
    return [{"t": None if t is None else max(0.0, round(t - offset, 2)), "lyric": lyric}
            for _, t, lyric in found]
