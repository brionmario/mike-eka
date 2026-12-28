"""The line to sing after this one, and how to show it, for exported videos.

The same rule as frontend/packages/shared/upnext.js, which explains it. Change both:
frontend/test/up-next.json holds them to the same answers."""

import math
from collections import namedtuple

TITLE = 4
FLASH = 2
COUNT_IN = 3

Line = namedtuple("Line", "t section lyric chords then", defaults=(None, None))
Cue = namedtuple("Cue", "line lyric chords name big left dots")


def _sung(line):
    return bool((line.lyric or "").strip())


def timed_lines(every):
    """The lines that can be shown, in singing order. If a section's first line
    has no time yet, its name goes to the first line that has. `then` is the
    next line to sing, where that one has no time."""
    out, name = [], ""
    for i, line in enumerate(every):
        name = (line.section or "").strip() or name
        if line.t is None:
            continue
        line = line._replace(section=name, then=_then(every, i))
        out.append(line)
        name = ""
    return sorted(out, key=lambda line: line.t)


def _then(every, i):
    name = ""
    for line in every[i + 1:]:
        name = (line.section or "").strip() or name
        if _sung(line):
            return line._replace(section=name) if line.t is None else None
    return None


def up_next(lines, t):
    i = max((n for n, line in enumerate(lines) if line.t <= t), default=-1)
    now = lines[i] if i >= 0 else None
    following, line = now and now.then, -1
    name = following.section if following else ""
    if not following:
        line = next((j for j in range(i + 1, len(lines)) if _sung(lines[j])), -1)
        if line == -1:
            return None
        following = lines[line]
        name = next((lines[j].section.strip() for j in range(line, i, -1) if (lines[j].section or "").strip()), "")
    timed = line != -1
    singing = bool(now and _sung(now))
    big = not singing if now else t >= TITLE and timed and following.t - TITLE >= FLASH
    wait = following.t - t if timed and not singing else math.inf
    return Cue(line, following.lyric.strip(), following.chords or "", name, big,
               math.ceil(wait) if big and COUNT_IN < wait < math.inf else None,
               max(0, math.ceil(wait)) if wait <= COUNT_IN else 0)
