"""The line to sing after this one, and how to show it, for exported videos.

The same rule as frontend/packages/shared/upnext.js, which explains it. Change both:
frontend/test/up-next.json holds them to the same answers."""

from collections import namedtuple

SOON = 5
TITLE = 2

Line = namedtuple("Line", "t section lyric chords then fill", defaults=(None, None, 1))
Cue = namedtuple("Cue", "lyric chords big")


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
    following = now and now.then or next((line for line in lines[i + 1:] if _sung(line)), None)
    if not following:
        return None
    free = not _sung(now) if now else t >= TITLE
    soon = following.t is not None and 0 < following.t - t <= SOON
    return Cue(following.lyric.strip(), following.chords or "", free and soon)
