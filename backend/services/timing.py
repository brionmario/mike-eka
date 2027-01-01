"""Auto timing: when each line is sung, worked out from the singer alone.

It doesn't understand the words. It listens for where the singing starts and
stops, how long each line should take, and for lines with the same words, which
parts of the recording sound the same. So it's a first draft, to play back and
fix, and it's best at songs with a chorus."""

import json
import math
import os
import re
import shutil
import subprocess
import sys
import unicodedata

if __package__:
    from .problems import Problem

STEP = 0.1                      # seconds between the places a line can start
RATE = 16000
LENGTHS = [2.5 * 1.09 ** n for n in range(18)]  # seconds a usual line might take, to 11
QUIET = 28                      # this many dB below the loud parts isn't singing
ALIKE = 0.5                     # two different lines can sound about this much the same
MATCH = 4                       # how much sounding the same counts
SKIP = 0.6                      # what it costs to leave a line's worth of singing without words
GAP = 0.25                      # what a gap costs before a section
SPLIT = 4.0                     # and in the middle of one
BREAK = 3.0                     # seconds without singing that make a break


def key(lyric):
    """The words without spaces and punctuation, to tell when a line comes back."""
    return "".join(c for c in lyric.lower() if unicodedata.category(c)[0] in "LMN") or lyric


def size(lyric):
    """About how many syllables, for comparing lines."""
    if re.search("[a-zA-Z]", lyric):
        return max(1, len(re.findall(r"[aeiouy]+", lyric.lower())))
    # Vowel signs and joiners belong to the letter before them.
    return max(1, len(re.findall(r"[\u0d85-\u0dc6](?!\u0dca)", lyric)) or len(re.sub(r"\s", "", lyric)))


# ---------------------------------------------------------------- listening


class Voice:
    """What the singer does, every STEP seconds."""

    def __init__(self, sound):
        import numpy as np
        hop, n = int(RATE * STEP / 5), 1024
        frames = (len(sound) - n) // hop // 5 * 5
        if frames < 50:
            raise ValueError("too short")
        window = np.hanning(n).astype("f4")
        hz = np.fft.rfftfreq(n, 1 / RATE)
        mel = 2595 * np.log10(1 + hz / 700)
        mid = np.linspace(2595 * np.log10(1 + 80 / 700), 2595 * np.log10(1 + 7000 / 700), 42)
        gap = mid[1] - mid[0]
        bands = np.clip(np.minimum((mel - mid[:-2, None]) / gap, (mid[2:, None] - mel) / gap), 0, None)
        tone, loud = [], []
        for at in range(0, frames, 2000):                       # a long song won't fit in memory at once
            cut = sound[np.arange(at, min(at + 2000, frames))[:, None] * hop + np.arange(n)]
            loud.append(np.sqrt((cut ** 2).mean(1)))
            tone.append(np.log(np.abs(np.fft.rfft(cut * window)) ** 2 @ bands.T + 1e-5))
        turn = np.cos(np.pi / 40 * (np.arange(40) + 0.5)[:, None] * np.arange(1, 14))
        tone = np.concatenate(tone) @ turn
        db = 20 * np.log10(np.concatenate(loud) + 1e-6)
        self.size = frames // 5
        db = db.reshape(-1, 5)
        self.level = db.max(1)
        self.on = self.level > max(np.percentile(self.level, 95) - QUIET, -60)
        if self.on.sum() * STEP < 2:
            raise ValueError("no singing")
        self.sung = np.concatenate([[0], np.cumsum(self.on)]) * STEP
        # Compared as shapes, so being louder doesn't make two parts alike.
        fine = np.repeat(self.on, 5)
        tone = (tone - tone[fine].mean(0)) / (tone[fine].std(0) + 1e-6) * fine[:, None]
        self.tone = tone.reshape(self.size, 5, 13).mean(1).astype("f4")
        self.attack = self._attack(np, db)

    def _attack(self, np, db):
        """0 to 1: how much this moment is like the start of a line. Best is
        the first sound after a silence. A dip in the voice counts for less."""
        smooth = np.clip(db.mean(1), self.level.max() - 45, None)
        before = np.append(smooth[0], smooth[:-1])
        for back in (2, 3):
            before[back:] = np.minimum(before[back:], smooth[:-back])
        after = np.maximum(smooth, np.append(smooth[1:], smooth[-1]))
        rise = np.clip((after - before) / 25, 0, 1) * self.on
        rest = np.zeros(self.size)
        quiet = 9
        for t in range(self.size):
            if self.on[t] and quiet:
                rest[t] = min(1, 0.4 + quiet * 0.15)
            quiet = 0 if self.on[t] else quiet + 1
        got = np.maximum(rise * 0.7, rest)
        # Only the best moment of each half second is a start.
        near = np.array([got[max(0, t - 2):t + 3].max() for t in range(self.size)])
        return np.where(got >= near, got, got * 0.4)

    def alike(self, seconds):
        """Every moment against every other: how alike the next `seconds` sound."""
        import numpy as np
        wide = max(4, round(seconds / STEP))
        n = self.size
        dots = self.tone @ self.tone.T
        # A running total along the diagonals.
        total = np.zeros((n + 1, n + 1), "f4")
        for t in range(n):
            total[t + 1, 1:] = total[t, :-1] + dots[t]
        out = np.zeros((n, n), "f4")
        m = n - wide
        if m <= 0:
            return out
        out[:m, :m] = total[wide:n, wide:n] - total[:m, :m]
        power = np.sqrt(np.maximum(np.diagonal(out), 1e-3))
        return out / power[:, None] / power


# ---------------------------------------------------------------- fitting


class Fit:
    def __init__(self, voice, lines, fixed, starts):
        import numpy as np
        self.np, self.voice, self.lines = np, voice, lines
        self.fixed = [None if t is None else min(voice.size - 1, max(0, round(t / STEP))) for t in fixed]
        self.gaps = [GAP if x else SPLIT for x in starts]
        sizes = np.array([size(x) for x in lines], float)
        # Lines in a song tend to be as many bars long, whatever their words.
        self.long = np.clip((sizes / np.median(sizes)) ** 0.5, 0.6, 1.6)
        self.names = [key(x) for x in lines]
        self.again = {k for k in self.names if self.names.count(k) > 1}

    def chorus(self):
        """The longest run of lines that comes back: its place and length."""
        best = (0, 0, 0)
        n = len(self.names)
        for i in range(n):
            for j in range(i + 1, n):
                k = 0
                while i + k < j and j + k < n and self.names[i + k] == self.names[j + k]:
                    k += 1
                best = max(best, (k, -i, i))
        return best[2], best[0]

    def best(self, progress=lambda part: None):
        np, v = self.np, self.voice
        place, count = self.chorus()
        starts = [t for t in range(v.size) if v.attack[t] >= 0.5]
        found = (-math.inf, None, None)
        for n, usual in enumerate(LENGTHS):
            progress(n / len(LENGTHS))
            if not count:
                found = max(found, (*self.path(usual, {}), usual), key=lambda x: x[0])
                continue
            same = v.alike(usual * 0.9)
            offsets = np.concatenate([[0], np.cumsum(self.long[place:place + count] * usual)[:-1]]) / STEP
            offsets = offsets.round().astype(int)
            tries = []
            for t in starts:
                at = t + offsets
                if at[-1] >= v.size or (self.fixed[place] is not None and abs(self.fixed[place] - t) > 3):
                    continue
                run = np.zeros(v.size)
                for o in offsets:
                    run[:v.size - o] += same[t + o, o:] / count
                run[max(0, t - 10):t + 10] = 0
                tries.append((float(run.max()), t))
            # The full fit is slow, so only for the ones that do come back.
            for _, t in sorted(tries, reverse=True)[:8]:
                rows = {self.names[place + k]: same[min(t + o, v.size - 1)] for k, o in enumerate(offsets)}
                found = max(found, (*self.path(usual, rows), usual), key=lambda x: x[0])
        score, path, usual = found
        if path is None:
            return None
        if self.again:                          # now from where each line really was
            same = v.alike(usual * 0.8)
            for _ in range(3):
                rows = {}
                for name in self.again:
                    at = [t for t, x in zip(path, self.names) if x == name]
                    rows[name] = np.median([same[t] for t in at], 0) if len(at) > 2 else np.mean([same[t] for t in at], 0)
                better = self.path(usual, rows)[1]
                if better is None or better == path:
                    break
                path = better
            path = self.settle(path)
        return path

    def settle(self, path):
        """The same line sounds the same however late it's cut, so all its
        copies can be late together. Move them together to where a line starts."""
        np, v = self.np, self.voice
        path = list(path)
        for name in dict.fromkeys(x for x in self.names if x in self.again):
            at = [i for i, x in enumerate(self.names) if x == name and self.fixed[i] is None]
            if not at:
                continue

            def good(by):
                spots = [path[i] + by for i in at]
                if any(t < 0 or t >= v.size or (i and t <= path[i - 1] + 5) or (i + 1 < len(path) and t >= path[i + 1] - 5)
                       for i, t in zip(at, spots)):
                    return -math.inf
                # A copy or two may start a little early or late.
                near = [max(v.attack[max(0, t - 1):t + 2]) for t in spots]
                return float(np.mean(near)) - abs(by) * 0.01

            by = max(range(-15, 16), key=good)
            if math.isfinite(good(by)):
                for i in at:
                    t = path[i] + by
                    path[i] = max((u for u in (t, t - 1, t + 1) if 0 <= u < v.size), key=lambda u: v.attack[u])
        return path

    def path(self, usual, rows):
        """The best place for every line, in order. `rows` says how alike each
        moment is to a line that comes back."""
        np, v = self.np, self.voice
        T, sung = v.size, v.sung[:-1]
        usual_steps = usual / STEP
        others = np.max(list(rows.values()), 0) if rows else np.zeros(T)
        cost = SKIP / usual
        score, back = None, []
        for i, name in enumerate(self.names):
            want = usual_steps * self.long[i]
            ahead = np.minimum(np.arange(T) + max(3, round(want * 0.7)), T)
            voiced = (v.sung[ahead] - sung) / (want * 0.7 * STEP)
            here = v.attack * 1.0 + np.minimum(voiced, 1) - 1
            if name in rows:
                here = here + MATCH * (rows[name] - ALIKE)
            else:                               # other words, so it shouldn't sound like those
                here = here - MATCH * np.clip(others - ALIKE, 0, None)
            if self.fixed[i] is not None:
                only = np.full(T, -np.inf)
                only[self.fixed[i]] = 0
                here = only
            if score is None:
                # If the first part is sung twice, it's the first time. Without
                # sections that could split it, so there it's left open.
                score = here - (1.5 if SPLIT in self.gaps else 1) * cost * sung
                back.append(None)
                continue
            want = usual_steps * self.long[i - 1]
            new, came = np.full(T, -np.inf), np.zeros(T, int)
            free = self.fixed[i] is not None or self.fixed[i - 1] is not None
            for d in range(1 if free else max(3, int(want * 0.5)), int(want * 2) + 1):
                if d >= T:
                    break
                got = score[:-d] - 4 * math.log(d / want) ** 2
                better = got > new[d:]
                new[d:][better] = got[better]
                came[d:][better] = np.nonzero(better)[0]
            # Or later: after a break, or singing that isn't in the words.
            wide = int(want)
            if wide < T:
                base = score[:T - wide] + cost * sung[wide:]
                top = np.maximum.accumulate(base)
                who = np.maximum.accumulate(np.where(base >= top, np.arange(len(base)), 0))
                got = top - cost * sung[wide:] - self.gaps[i]
                better = got > new[wide:]
                new[wide:][better] = got[better]
                came[wide:][better] = who[better]
            score = new + here
            back.append(came)
        want = min(T, round(usual_steps * self.long[-1]))
        ends = np.minimum(np.arange(T) + want, T)
        score = score - cost * (v.sung[-1] - v.sung[ends])
        t = int(np.argmax(score))
        if not np.isfinite(score[t]):
            return -math.inf, None
        total, path = float(score[t]), [t]
        for came in reversed(back[1:]):
            t = int(came[t])
            path.append(t)
        return total, path[::-1]


def fit(sound, lines, progress=lambda part: None):
    """`lines` are {"lyric", "t", "section"}, where a `t` that isn't None stays as
    it is, and `section` is the name of one that starts there.
    Returns a time for each, or None for one without words that has no break."""
    voice = Voice(sound)
    words = [i for i, x in enumerate(lines) if x["lyric"].strip()]
    # A line without words, like a break, also comes between sections. With no
    # sections at all, a gap could be anywhere.
    named = any((x.get("section") or "").strip() for x in lines)
    starts = [not named or bool((lines[i].get("section") or "").strip()) or i - 1 not in words for i in words]
    path = Fit(voice, [lines[i]["lyric"] for i in words], [lines[i]["t"] for i in words], starts).best(progress)
    if path is None:
        raise OverflowError("the lines don't fit")
    out = [x["t"] for x in lines]
    for i, t in zip(words, path):
        if out[i] is None:
            out[i] = round(t * STEP, 2)
    # An intro starts the song, and a break starts where the singing stops.
    for i, x in enumerate(lines):
        if x["lyric"].strip() or out[i] is not None:
            continue
        before = next((j for j in range(i - 1, -1, -1) if out[j] is not None), None)
        after = next((j for j in words if j > i), None)
        end = out[after] if after is not None else voice.size * STEP
        if before is None:
            out[i] = 0.0 if end >= 1 else None
        elif lines[before]["lyric"].strip():
            out[i] = rest(voice, out[before], end)
    return out


def rest(voice, start, end):
    """Where the longest silence between two times starts, if there's a break."""
    best = run = 0
    at = None
    for t in range(round(start / STEP), min(round(end / STEP), voice.size)):
        run = 0 if voice.on[t] else run + 1
        if run > best:
            best, at = run, t - run + 1
    return round(at * STEP, 2) if best * STEP >= BREAK else None


# ---------------------------------------------------------------- the job


def find(project, sheets, runner, progress, song, lines):
    """Returns [{"lyric", "t"}], one for each line it was given."""
    voice = sheets.voice(song)
    if not voice:
        raise Problem("Auto timing listens to the singer alone, and this song doesn’t have that recording.", "missing")
    if not any(x["lyric"].strip() and x["t"] is None for x in lines):
        raise Problem("There are no words left to time.")
    set_already = [x["t"] for x in lines if x["lyric"].strip() and x["t"] is not None]
    if any(b <= a for a, b in zip(set_already, set_already[1:])):
        raise Problem("Some times you’ve set are out of order. Fix those first, or time every line.")
    progress("Listening to the singer", 0.0)
    folder = project.work_folder()
    try:
        sheet = os.path.join(folder, "lines.json")
        with open(sheet, "w", encoding="utf-8") as fh:
            json.dump(lines, fh)

        def on_line(line):
            if m := re.fullmatch(r"(\d+)%\s*", line):
                progress("Finding each line", int(m.group(1)) / 100)

        # On its own, so it can be cancelled and gives its memory back.
        code = runner.run([sys.executable, os.path.abspath(__file__), voice, sheet], on_line)
        if code == 3:
            raise Problem("There isn’t enough singing in this song to time it by. Tap to time it instead.")
        if code == 4:
            raise Problem("The lines don’t fit between the times you’ve set. Check those times, or time every line.")
        if code:
            raise Problem("Auto timing didn’t work. Try again, or tap to time it.")
        with open(sheet, encoding="utf-8") as fh:
            times = json.load(fh)
        return [{"lyric": x["lyric"], "t": t} for x, t in zip(lines, times)]
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def main():
    import numpy as np
    source, sheet = sys.argv[1:]
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", source, "-ac", "1", "-ar", str(RATE),
                          "-f", "f32le", "-"], stdout=subprocess.PIPE, check=True).stdout
    with open(sheet, encoding="utf-8") as fh:
        lines = json.load(fh)
    try:
        times = fit(np.frombuffer(raw, "f4"), lines, lambda part: print(f"{part * 100:.0f}%", flush=True))
    except ValueError as exc:
        print(exc)
        sys.exit(3)
    except OverflowError as exc:
        print(exc)
        sys.exit(4)
    with open(sheet, "w", encoding="utf-8") as fh:
        json.dump(times, fh)


if __name__ == "__main__":
    main()
