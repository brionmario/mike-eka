#!/usr/bin/env python3
"""
Render a lyrics + chords video from a song sheet and an audio track.

    ./backend/render.sh songs/my-song

The words are the party screen's: the sizes, fonts and colours here are the ones in
frontend/packages/shared/party.css, and lines are laid out as stage.js does it.
Around them a movie has what a film needs: a title, changes between lines, a
count-in, the song's name, and an ending. There are three looks: see LOOKS.
See songs/_template.txt for the format of a song sheet.
"""

import argparse
import math
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from functools import lru_cache

try:
    from PIL import Image, ImageChops, ImageDraw, ImageFont
except ImportError:
    sys.exit("Pillow is required:  pip install pillow")

try:
    from . import upnext
except ImportError:  # run as a program, by render.sh and videos.py
    import upnext

# ---------------------------------------------------------------- appearance

W, H = 1920, 1080
FPS = 30
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Background presets. The studio reads this table for its picker.
BG_PRESETS = {
    "dusk":     ((14, 17, 26), (28, 24, 42)),
    "midnight": ((5, 8, 17), (13, 27, 46)),
    "ember":    ((26, 15, 10), (46, 21, 8)),
    "forest":   ((6, 20, 15), (15, 42, 30)),
    "plum":     ((19, 10, 28), (42, 16, 51)),
    "mono":     ((16, 16, 16), (28, 28, 28)),
}
STAGE = "mike-eka.png"     # the party screen's own background
DEFAULT_BG = STAGE
SCRIM = 0.55

PINK = (255, 61, 127)
COCONUT = (255, 246, 227)
TURMERIC = (255, 194, 46)
MUTED = (205, 184, 216)
GRAPE = (107, 47, 160)
PLUM = (43, 16, 56)
PLUM_UP = (59, 26, 80)
DEEP = (217, 31, 98)       # pink that can be read on yellow
BROWN = (90, 58, 24)       # quieter words on yellow
TAG = (44, 16, 56)         # a chord's box. Not quite PLUM, so it isn't sung with the words
CABLE = (217, 154, 18)
DIM = (165, 143, 178)
SUNG_DIM = (154, 92, 134)

# Sizes, from party.css. There, 1cqw is a hundredth of the stage's width.
CQW = W / 100
SZ_LYRIC = 6.2 * CQW
SZ_NEXT = 3.4 * CQW
SZ_SECTION = 1.9 * CQW
SZ_LABEL = 2.3 * CQW
GAP = 2.4 * CQW
ROOM = 0.94 * W            # the widest a line can be
SMALLEST = 0.6             # of the usual size. A longer line goes on more rows.
PAD = 0.12                 # each side of a line, in letter heights
EDGE = 3.75 * CQW          # how far the corners' words are from the sides
BAR = 6

# Seconds
CHANGE = 0.35              # one line giving way to the next
TITLE = 5                  # the longest the title stays, over an intro
COUNT = 3                  # dots that go out before the singing starts
FADE = 0.8                 # to dark, at the end

# The first of these with a letter draws it, as in a browser.
FONTS = [
    os.path.join(ROOT, "brand", "fonts", "Baloo2.ttf"),
    os.path.join(ROOT, "brand", "fonts", "Yaldevi.ttf"),
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/System/Library/Fonts/Apple Symbols.ttf",
]

CHORD_RE = re.compile(
    r"^(N\.?C\.?|[A-G][#b]?"
    r"(?:maj|min|dim|aug|sus|add|m|M|\+|°|ø)?"
    r"[0-9]*"
    r"(?:(?:maj|min|dim|aug|sus|add|no)?[0-9]+)*"
    r"(?:/[A-G][#b]?)?)$"
)

# ------------------------------------------------------------------- parsing


class Block:
    def __init__(self, start, chords, lyric, mark, fill=1):
        self.start = start
        self.chords = chords        # raw chord line, column-aligned to lyric
        self.lyric = lyric
        self.mark = mark            # section marker, e.g. "Chorus"
        self.fill = fill            # how fast the highlight fills
        self.end = None
        self.then = None            # the next line to sing, where it has no time


def parse_time(s):
    """'1:23.5', '83.5' or '1:23' -> seconds."""
    s = s.strip()
    if ":" in s:
        mins, _, secs = s.partition(":")
        return int(mins) * 60 + float(secs)
    return float(s)


def parse_fill(s):
    """'1.4' -> 1.4, kept to what the studio offers. The same as readFill in sheet.js."""
    try:
        return min(3, max(0.5, math.floor(float(s) * 100 + 0.5) / 100)) if s else 1
    except ValueError:
        return 1


def is_chord_line(line):
    toks = line.split()
    # "-" holds the chord before it for another bar.
    return any(t != "-" for t in toks) and all(t == "-" or CHORD_RE.match(t) for t in toks)


def timed_blocks(every):
    """Lines with no time yet stay out of the video, except as what's next."""
    lines = upnext.timed_lines([upnext.Line(b.start, b.mark, b.lyric, b.chords, None, b.fill) for b in every])
    blocks = []
    for line in lines:
        block = Block(line.t, line.chords, line.lyric, line.section or None, line.fill)
        block.then = line.then
        blocks.append(block)
    return blocks


def parse_sheet(path):
    meta, blocks = {}, []
    with open(path, encoding="utf-8") as fh:
        raw = fh.read()

    head, _, body = raw.partition("\n---")
    if not body:
        head, body = "", raw

    for line in head.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        key, _, val = line.partition(":")
        meta[key.strip().lower()] = val.strip()

    pending = None
    for line in body.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue

        stamp = re.match(r"^\s*\[([0-9:.]+|--:--)(?:\s+([0-9.]+)x)?\]\s*(.*)$", line)
        if stamp:
            if pending:
                blocks.append(pending)
            untimed = stamp.group(1) == "--:--"
            pending = Block(None if untimed else parse_time(stamp.group(1)), None, None,
                            stamp.group(3).strip() or None, parse_fill(stamp.group(2)))
            continue

        if pending is None:
            continue
        # Chords come first in a block, then the lyric. Keep leading spaces on
        # the chord line: the columns are what aligns chords over syllables.
        if pending.lyric is None and pending.chords is None and is_chord_line(line):
            pending.chords = line.rstrip()
        elif pending.lyric is None:
            pending.lyric = line.strip()
        elif pending.chords is None and is_chord_line(line):
            pending.chords = line.rstrip()

    if pending:
        blocks.append(pending)

    return meta, timed_blocks(blocks)


# ------------------------------------------------------------------ drawing


def letters(text):
    """Split into letters, each with the vowel signs and joiners that belong to it."""
    out = []
    for c in text:
        if out and (c in "\u200c\u200d" or unicodedata.category(c) in ("Mn", "Mc", "Me")):
            out[-1] += c
        else:
            out.append(c)
    return out


def singing_time(lyric, start, end, fill=1):
    """How long a line takes to sing. The same guess as singingTime in sheet.js:
    frontend/test/fills.json holds both to the same answers."""
    sung = re.sub(r"\s+", "", lyric)
    room = (end - start) * 0.95
    guess = min(room, 0.6 + len(letters(sung)) * (0.2 if re.search("[a-zA-Z]", sung) else 0.45))
    return max(0.4, min(room, guess / fill))


# ---------------------------------------------------------------- lettering


@lru_cache(None)
def load_font(path, size, weight):
    font = ImageFont.truetype(path, size)
    try:
        axis = font.get_variation_axes()[0]
        font.set_variation_by_axes([min(max(weight, axis["minimum"]), axis["maximum"])])
    except OSError:
        pass                            # it only has the one weight
    return font


@lru_cache(None)
def has_letter(path, char):
    """A font draws the same box for every letter it doesn't have."""
    font = ImageFont.truetype(path, 40, layout_engine=ImageFont.Layout.BASIC)
    drawn, box = (font.getmask(c) for c in (char, "\uffff"))
    return drawn.size != box.size or bytes(drawn) != bytes(box)


class Type:
    """Text in one size and weight, from the first of `paths` that has each letter."""

    def __init__(self, paths, size, weight):
        self.paths, self.size, self.weight = tuple(paths), size, weight
        up, down = load_font(self.paths[0], 1000, weight).getmetrics()
        self.up, self.down = up * size / 1000, down * size / 1000

    def sized(self, size):
        return Type(self.paths, size, self.weight)

    def baseline(self, height):
        """How far down a row of this height the letters stand, as in CSS."""
        return (height - self.up - self.down) / 2 + self.up

    def runs(self, text):
        out = []
        for letter in letters(text):
            path = next((p for p in self.paths if has_letter(p, letter[0])), self.paths[0])
            if out and out[-1][0] == path:
                out[-1][1] += letter
            else:
                out.append([path, letter])
        return [(load_font(path, self.size, self.weight), part) for path, part in out]

    def width(self, text):
        return sum(font.getlength(part) for font, part in self.runs(text))

    def reach(self, text, column, after):
        """How far along a column is. One inside a letter and its vowel signs goes
        `after` the letter, or before it. Letters joined into one share its width
        evenly. It's what a browser does, which is where stage.js gets it."""
        joined = []
        for letter in letters(text):
            if joined and joined[-1][-1].endswith("\u200d"):
                joined[-1].append(letter)
            else:
                joined.append([letter])
        done, x = "", 0
        for group in joined:
            start, done = len(done), done + "".join(group)
            end = self.width(done)
            for n, letter in enumerate(group):
                if column <= start or (column < start + len(letter) and not after):
                    return x + (end - x) * n / len(group)
                start += len(letter)
                if column < start:
                    return x + (end - x) * (n + 1) / len(group)
            x = end
        return x

    def draw(self, draw, x, y, text, colour):
        """`y` is where the letters stand."""
        for font, part in self.runs(text):
            draw.text((x, y), part, font=font, fill=colour, anchor="ls")
            x += font.getlength(part)

    def shorten(self, text, room):
        if self.width(text) <= room:
            return text
        kept = letters(text)
        while kept and self.width("".join(kept).rstrip() + "…") > room:
            kept.pop()
        return "".join(kept).rstrip() + "…"

    def wrap(self, text, room):
        """Rows of (where it starts in the text, the words)."""
        rows = []
        for word in re.finditer(r"\S+", text):
            if rows and self.width(text[rows[-1][0]:word.end()]) <= room:
                rows[-1] = (rows[-1][0], text[rows[-1][0]:word.end()])
            else:
                rows.append((word.start(), word.group(0)))
        return rows

    def balance(self, text, room):
        """The same number of rows, but about as long as each other."""
        rows = self.wrap(text, room)
        low, high = 0, room
        while high - low > 1:
            mid = (low + high) / 2
            tried = self.wrap(text, mid)
            if len(tried) == len(rows) and all(self.width(t) <= mid for _, t in tried):
                rows, high = tried, mid
            else:
                low = mid
        return rows


class Fonts:
    def __init__(self, lyric=None, chord=None):
        words = [p for p in [lyric, *FONTS] if p and os.path.exists(p)]
        chords = [p for p in [chord, *FONTS] if p and os.path.exists(p)]
        if not words:
            sys.exit("Could not load a font for the words.")
        self.lyric = Type(words, SZ_LYRIC, 700)
        self.words = words
        self.title = Type(words, SZ_LYRIC, 800)
        self.credit = Type(words, SZ_LYRIC / 2, 600)
        self.next = Type(words, SZ_NEXT, 600)
        self.section = Type(words, SZ_SECTION, 600)
        self.label = Type(words, SZ_LABEL, 600)
        self.name = Type(words, SZ_SECTION, 700)
        self.chord = Type(chords, SZ_LYRIC / 2, 700)
        self.chords_only = Type(chords, SZ_LYRIC * 1.1, 700)


def credit(meta):
    """Who to name under the title: the original singer, the cover artist, or both."""
    cover = meta.get("cover")
    return " · ".join(x for x in (meta.get("artist"), cover and f"cover by {cover}") if x)


# --------------------------------------------------------------- background


def gradient_bg(top, bottom):
    base = Image.new("RGB", (1, H))
    px = base.load()
    for y in range(H):
        t = y / max(H - 1, 1)
        px[0, y] = tuple(
            round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)
        )
    return base.resize((W, H), Image.BILINEAR)


def cover_fit(img):
    """Scale to fill 1920x1080, cropping the overflow."""
    scale = max(W / img.width, H / img.height)
    img = img.resize(
        (max(W, round(img.width * scale)), max(H, round(img.height * scale))),
        Image.LANCZOS,
    )
    left = (img.width - W) // 2
    top = (img.height - H) // 2
    return img.crop((left, top, left + W, top + H))


def is_stage(spec):
    """Mike is on the stage already. Any other background gets the logo."""
    return os.path.basename((spec or DEFAULT_BG).strip()) == STAGE


def resolve_bg(spec, sheet_dir, scrim=None):
    """A preset name or an image path. Anything else falls back to the stage."""
    spec = (spec or DEFAULT_BG).strip()

    if spec.lower() in BG_PRESETS:
        return gradient_bg(*BG_PRESETS[spec.lower()])

    # Image: try as given, relative to the sheet, then in backgrounds/.
    for cand in (spec,
                 os.path.join(sheet_dir, spec),
                 os.path.join(ROOT, "backgrounds", spec)):
        if cand and os.path.isfile(cand):
            try:
                img = cover_fit(Image.open(cand).convert("RGB"))
            except OSError as exc:
                print(f"  background {spec!r} could not be read ({exc})")
                break
            # Darken it so the lyric stays readable over any photo. The stage
            # was drawn to have words on it.
            if scrim is None:
                scrim = 0 if os.path.basename(cand) == STAGE else SCRIM
            if scrim > 0:
                veil = Image.new("RGB", (W, H), (0, 0, 0))
                img = Image.blend(img, veil, min(max(scrim, 0.0), 1.0))
            return img

    print(f"  can't use the background {spec!r}; using a plain one")
    return Image.new("RGB", (W, H), PLUM)


# ------------------------------------------------------------------ drawing


class Lyric:
    """A line's place on the screen: its rows, and each chord over its syllable."""

    def __init__(self, fonts, lyric, chords, room=ROOM, left=None, smallest=SMALLEST, tallest=math.inf, tags=False):
        """In the middle, or from `left`. `tags` puts each chord in a little box."""
        self.lyric, self.tags = lyric.strip(), tags
        spots = [(m.group(0), m.start()) for m in re.finditer(r"\S+", chords or "")]
        font = fonts.lyric
        scale = room / (font.width(self.lyric) + 2 * PAD * font.size)
        size = font.size * min(1, max(scale, smallest))
        while True:
            self.lay_out(font.sized(size), fonts.chord, spots, room, left, scale < smallest)
            if self.height <= tallest or size < 40:
                break
            size *= 0.92

    def lay_out(self, font, chord, spots, room, left_edge, many):
        lyric, tags, em = self.lyric, self.tags, font.size
        self.font, self.chord = font, chord.sized(em * (0.36 if tags else 0.5))
        self.row = em * (2.1 if many and spots else 1.45)
        self.above = em * (0.62 if tags else 0.85) if spots and not many else 0
        rows = font.balance(lyric, room - 2 * PAD * em) if many else [(0, lyric)]
        # Each row: where it starts in the text, its words, left edge, width.
        self.rows = [(at, text, (W - font.width(text)) / 2 if left_edge is None else left_edge, font.width(text)) for at, text in rows]
        self.height = self.above + self.row * len(self.rows)
        self.chords, self.boxes = [], []        # (chord, x, y), from the top of the line
        box = min(x for *_, x, _ in self.rows) - PAD * em
        clear, last = -math.inf, None
        pad = em * 0.1 if tags else 0
        for name, column in spots:
            n = max(i for i, row in enumerate(self.rows) if row[0] <= min(column, len(lyric) - 1))
            at, text, x, _ = self.rows[n]
            wide, tall = self.chord.width(name) + 2 * pad, em * (0.5 if tags else 0.6)
            if many and n != last:
                last, clear = n, box
            past = max(0, column - len(lyric)) * (wide if many else self.row * 0.18)
            left = max(x + font.reach(text, column - at, after=not many) + past, clear)
            clear = left + wide + tall * 0.2
            bottom = self.row * (n + 0.5) - em * 0.62 if many else self.above - pad
            self.chords.append((name, left + pad, bottom - tall + self.chord.baseline(tall)))
            if tags:
                self.boxes.append((left, bottom - tall, left + wide, bottom))

    def draw(self, draw, top, colour, with_chords=True):
        for n, (_, text, x, _) in enumerate(self.rows):
            self.font.draw(draw, x, top + self.above + self.row * n + self.font.baseline(self.row), text, colour)
        for x0, y0, x1, y1 in self.boxes if with_chords else ():
            draw.box((x0, top + y0, x1, top + y1), self.font.size * 0.1, TAG)
        for name, x, y in self.chords if with_chords else ():
            self.chord.draw(draw, x, top + y, name, TURMERIC)

    def filled(self, top, part):
        """The boxes that have been sung, one row after the other."""
        left = part * sum(width for *_, width in self.rows)
        for n, (_, _, x, width) in enumerate(self.rows):
            if left <= 0:
                return
            y = top + self.above + self.row * n
            # A finished row takes in the last letter's overhang too.
            end = x + left if left < width else x + width + PAD * self.font.size
            yield (round(x), round(y), round(end), round(y + self.row))
            left -= width


def ease(x):
    """0 to 1, starting and stopping gently."""
    x = min(max(x, 0), 1)
    return x * x * (3 - 2 * x)


class Ink:
    """Words that can move and fade: a mask for each colour, drawn into like a picture."""

    def __init__(self):
        self.masks = {}

    def _on(self, colour):
        if colour not in self.masks:
            self.masks[colour] = Image.new("L", (W, H))
        return ImageDraw.Draw(self.masks[colour])

    def text(self, at, text, font, fill, anchor):
        self._on(fill).text(at, text, font=font, fill=255, anchor=anchor)

    def box(self, box, radius, fill):
        self._on(fill).rounded_rectangle(box, radius=radius, fill=255)

    def pill(self, box, fill):
        self.box(box, (box[3] - box[1]) / 2, fill)

    def plus(self, other):
        both = Ink()
        both.masks = dict(self.masks)
        for colour, mask in other.masks.items():
            both.masks[colour] = ImageChops.lighter(both.masks[colour], mask) if colour in both.masks else mask
        return both

    def onto(self, img, down=0, strength=1, instead=None):
        """Put it on a picture, moved `down` a little. `instead` swaps colours."""
        for colour, mask in self.masks.items():
            box = mask.getbbox()
            if not box:
                continue
            mask = mask.crop(box)
            if strength < 1:
                mask = mask.point([round(v * strength) for v in range(256)])
            img.paste((instead or {}).get(colour, colour), (box[0], box[1] + round(down)), mask)
        return img


class Card:
    """What's on screen for one line, as its look arranges it. `back` is what stays
    put: the background, and what's in the corners. `words` is the line, and `extra`
    is what's around it: they come and go. `base` is all of it, and `sung` is the
    same with the line filled in, if it's one to sing."""

    def __init__(self, look, back, block=None, cue=None, n=-1, title=False):
        """`n` is which block it is. A big cue is shown in place of that block."""
        self.back, self.sung, self.n, self.top = back, None, n, 0
        self.words, self.extra = Ink(), Ink()
        self.waiting = waiting = bool(cue and cue.big)
        self.lyric = self.chords = None
        if title:
            look.arrange_title(self)
        else:
            words = cue if waiting else block
            if (words.lyric or "").strip():
                self.lyric = Lyric(look.fonts, words.lyric, words.chords, **look.LYRIC)
                self.height = self.lyric.height
            else:
                font = look.fonts.chords_only
                self.chords = self.chord_rows(font, (words.chords or "").split() or ["♪"], look.LYRIC)
                self.height = len(self.chords) * font.size * 1.45
            look.arrange(self, cue)
            if self.lyric:
                self.lyric.draw(self.words, self.top, look.WAITING if waiting else look.WORDS, with_chords=not waiting)
            else:
                row = font.size * 1.45
                for i, chords in enumerate(self.chords):
                    for name, x in chords:
                        font.draw(self.words, x, self.top + row * i + font.baseline(row), name, look.CHORDS_ONLY)
        self.ink = self.words.plus(self.extra)
        self.base = self.ink.onto(back.copy())
        if self.lyric and not waiting:
            sung = self.words.onto(back.copy(), instead=look.SINGING)
            # Everything but the line itself is the same in both.
            self.sung = self.base.copy()
            for box in self.lyric.filled(self.top, 1):
                self.sung.paste(sung.crop(box), box[:2])

    @property
    def line_top(self):
        return self.top + self.lyric.above

    def pill(self, font, text, top, fill, colour, left=None):
        wide, tall = font.width(text), font.size * 1.7
        pad = font.size * 0.8
        x = (W - wide) / 2 - pad if left is None else left
        self.extra.pill([x, top, x + wide + 2 * pad, top + tall], fill)
        font.draw(self.extra, x + pad, top + font.baseline(tall), text, colour)

    @staticmethod
    def chord_rows(font, names, place):
        room, left = place.get("room", ROOM), place.get("left")
        gap, rows = font.size * 0.6, [[]]
        x = 0
        for name in names:
            wide = font.width(name)
            if rows[-1] and x + wide > room:
                rows.append([])
                x = 0
            rows[-1].append((name, x, wide))
            x += wide + gap
        return [[(name, x + ((W - row[-1][1] - row[-1][2]) / 2 if left is None else left)) for name, x, _ in row] for row in rows]

    def at(self, part):
        """The picture with this much of the line sung, from 0 to 1."""
        img = self.base.copy()
        if self.sung and part > 0:
            for box in self.lyric.filled(self.top, min(part, 1)):
                if box[2] > box[0]:
                    img.paste(self.sung.crop(box), box[:2])
        return img


def between(look, old, new, x, same):
    """Partway from one card to the next: the old line goes up and out, and the new
    one comes up into place. The `same` line goes to where it's sung, and lights up."""
    x = ease(x)
    img = old.back.copy() if old.back is new.back else Image.blend(old.back, new.back, x)
    if same:
        old.ink.onto(img, (new.line_top - old.line_top) * x, 1 - x)
    else:
        old.ink.onto(img, -0.75 * look.TRAVEL * x, max(0, 1 - 1.6 * x), look.SINGING if old.sung else None)
    return new.ink.onto(img, coming_down(look, old, new, x, same), x)


def coming_down(look, old, new, x, same):
    """How far below its place the new line is. `x` is eased already."""
    return round((old.line_top - new.line_top if same else look.TRAVEL) * (1 - x))


@lru_cache(None)
def mike(name, tall):
    """The mascot, from brand/logo."""
    img = Image.open(os.path.join(ROOT, "brand", "logo", name + ".png")).convert("RGBA")
    img = img.crop(img.getbbox())
    return img.resize((round(img.width * tall / img.height), tall), Image.LANCZOS)


@lru_cache(None)
def dot(size):
    big = Image.new("L", (size * 4, size * 4))
    ImageDraw.Draw(big).ellipse([0, 0, size * 4 - 1, size * 4 - 1], fill=255)
    return big.resize((size, size), Image.LANCZOS)


def still_on(n, left):
    """1 until the nth of the count goes out, which takes a quarter of a second."""
    return min(max(left - (COUNT - 1 - n), 0) * 4, 1)


def faded(sprite, strength):
    """A see-through picture, made more so."""
    out = sprite.copy()
    out.putalpha(sprite.getchannel("A").point([round(v * min(max(strength, 0), 1)) for v in range(256)]))
    return out


def lighter(img, box, radius, amount=0.13):
    """A see-through panel, which suits any background."""
    box = [round(v) for v in box]
    under = img.crop(box)
    mask = Image.new("L", (under.width * 4, under.height * 4))
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, mask.width - 1, mask.height - 1], radius=radius * 4, fill=255)
    img.paste(Image.blend(under, Image.new("RGB", under.size, COCONUT), amount), box[:2], mask.resize(under.size, Image.LANCZOS))


class Movie:
    """Any moment of the song, as a picture. This is the Stage look, which is the
    party screen's. The other looks change what's below LOOK."""

    WORDS, WAITING, CHORDS_ONLY = COCONUT, MUTED, TURMERIC
    SINGING = {COCONUT: PINK}  # what the words turn into
    LYRIC = {}                 # how a line is laid out: see Lyric
    TRAVEL = 64                # how far a line moves as it comes in

    def __init__(self, blocks, meta, bg, fonts, duration, up_next=True, progress=True, logo=False):
        self.blocks, self.meta, self.fonts = blocks, meta, fonts
        self.duration, self.up_next, self.progress = duration, up_next, progress
        self.lines = [upnext.Line(b.start, b.mark, b.lyric, b.chords, b.then) for b in blocks]
        section = ""
        self.sections = [section := b.mark or section for b in blocks]
        for i, b in enumerate(blocks):
            b.end = blocks[i + 1].start if i + 1 < len(blocks) else duration
        self.bg = self.with_logo(bg) if logo else bg
        self.foot = self.with_foot(self.bg)
        self.title_back = self.with_title(self.bg)
        self.backs, self.cards, self.card = {}, {}, None
        self.first = next((b.start for b in blocks if (b.lyric or "").strip()), None)
        self.title_end = self.title_time()
        self.ending = self.end_time()
        self.scenes = self.all_scenes()

    # ---------------------------------------------------------------- LOOK

    def arrange(self, card, cue):
        """Say where the line goes, and draw what's around it."""
        fonts, under = self.fonts, SZ_NEXT * 1.5
        card.top = (H - card.height - GAP - under) / 2
        below = card.top + card.height + GAP
        card.dots = below + under / 2
        if card.waiting:
            card.pill(fonts.label, "Up next", 8.4 * CQW, GRAPE, COCONUT)
        elif cue:
            for n, (_, text) in enumerate(fonts.next.wrap(cue.lyric, ROOM)):
                y = below + under * n + fonts.next.baseline(under)
                fonts.next.draw(card.extra, (W - fonts.next.width(text)) / 2, y, text, MUTED)

    def arrange_title(self, card):
        fonts, rows = self.fonts, []
        name = self.meta.get("title", "")
        big = fonts.title.sized(fonts.title.size * 1.25)
        if big.width(name) > ROOM * 0.9:
            big = fonts.title
        for font, words, colour in ((big, name, COCONUT), (fonts.credit, credit(self.meta), MUTED)):
            rows += [(font, text, colour) for _, text in font.wrap(words, ROOM * 0.9)]
        tall = fonts.label.size * 1.7 + GAP * 0.6
        y = (H - tall - sum(font.size * 1.35 for font, *_ in rows)) / 2
        card.pill(fonts.label, "Karaoke", y, TURMERIC, PLUM)
        y += tall
        for font, text, colour in rows:
            font.draw(card.extra, (W - font.width(text)) / 2, y + font.baseline(font.size * 1.35), text, colour)
            y += font.size * 1.35

    def with_title(self, bg):
        return bg

    @staticmethod
    def with_logo(bg):
        img = bg.copy()
        path = os.path.join(ROOT, "brand", "logo", "logo-on-dark.png")
        if os.path.isfile(path):
            logo = Image.open(path).convert("RGBA")
            logo = logo.crop(logo.getbbox())
            logo = logo.resize((round(logo.width * 92 / logo.height), 92), Image.LANCZOS)
            img.paste(logo, (round(W - EDGE - logo.width), 44), logo)
        return img

    def with_foot(self, bg):
        """The song's name, and the track the progress runs along."""
        img = bg.copy()
        draw, name, by = ImageDraw.Draw(img), self.fonts.name, self.fonts.section
        y = H - 74
        title = name.shorten(self.meta.get("title", ""), W * 0.45)
        name.draw(draw, EDGE, y, title, COCONUT)
        x = EDGE + (name.width(title) + 20 if title else 0)
        by.draw(draw, x, y, by.shorten(credit(self.meta), W * 0.86 - x), MUTED)
        if self.progress:
            lighter(img, self.track(), BAR / 2, 0.2)
        return img

    @staticmethod
    def track():
        return (EDGE, H - 48, W - EDGE, H - 48 + BAR)

    def back(self, section):
        """The bottom of the picture is the same all through, and the section goes on top."""
        if section not in self.backs:
            img, font = self.foot, self.fonts.section
            if section:
                img = img.copy()
                text, tall = font.shorten(section, 0.38 * W), font.size * 1.6
                lighter(img, (EDGE, 52, EDGE + font.width(text) + font.size * 1.4, 52 + tall), tall / 2)
                font.draw(ImageDraw.Draw(img), EDGE + font.size * 0.7, 52 + font.baseline(tall), text, COCONUT)
            self.backs[section] = img
        return self.backs[section]

    # ------------------------------------------------------------ what's when

    def title_time(self):
        """How long the title stays over an intro. It's gone by the time the
        singer needs the first line."""
        if not self.first or not self.meta.get("title"):
            return 0
        end = min(TITLE, max(self.first - upnext.SOON, min(2.5, self.first - 1.5)))
        return end if end >= 1.2 else 0

    def end_time(self):
        """When the title comes back, if the song goes on after the last line."""
        sung = [b for b in self.blocks if (b.lyric or "").strip()]
        if not sung or sung[-1].then or not self.meta.get("title"):
            return math.inf
        last = sung[-1]
        done = max(last.start + singing_time(last.lyric, last.start, last.end, last.fill) + 1.5, self.blocks[-1].start)
        return done if self.duration - done >= 3 else math.inf

    def scene(self, t):
        """(which block, how it's shown) at a moment, and the cue for the next line."""
        i = max((n for n, b in enumerate(self.blocks) if b.start <= t), default=-1)
        cue = upnext.up_next(self.lines, t)
        if t < self.title_end or t >= self.ending:
            return (None, "title"), None
        if cue and cue.big and self.up_next:
            return (i, "waiting"), cue
        if i < 0:
            return (None, "title"), None
        return (i, "line"), cue and cue._replace(big=False)

    def all_scenes(self):
        """[when it starts to come in, when it counts from, what, cue]"""
        times = {0, self.title_end, upnext.TITLE, self.ending, *(b.start for b in self.blocks)}
        times |= {b.start - upnext.SOON for b in self.blocks}
        out = []
        for t in sorted(t for t in times if 0 <= t < math.inf):
            what, cue = self.scene(t)
            if out and out[-1][2] == what:
                continue
            free = CHANGE
            if out and out[-1][2][1] == "line":
                # A line being sung stays until it's done.
                b = self.blocks[out[-1][2][0]]
                if (b.lyric or "").strip():
                    free = t - b.start - singing_time(b.lyric, b.start, b.end, b.fill)
            lead = min(CHANGE, max(0, free), t - out[-1][1]) if out else 0
            out.append((t - lead, t, what, cue))
        return out

    def get_card(self, n):
        if n not in self.cards:
            _, _, (i, how), cue = self.scenes[n]
            if how == "title":
                card = Card(self, self.title_back, title=True)
            else:
                section = self.sections[i] if how == "line" else ""
                card = Card(self, self.back(section), self.blocks[i] if i >= 0 else None, cue, i)
            self.cards = {k: v for k, v in self.cards.items() if k == n - 1}    # they're big
            self.cards[n] = card
        return self.cards[n]

    def frame(self, t):
        n = max(k for k, scene in enumerate(self.scenes) if scene[0] <= t or k == 0)
        comes, _, (i, how), _ = self.scenes[n]
        old = self.get_card(n - 1) if n and t < comes + CHANGE else None
        card = self.card = self.get_card(n)
        part = 0
        if card.sung:
            b = self.blocks[i]
            part = (t - b.start) / singing_time(b.lyric, b.start, b.end, b.fill)
        if old:
            same = old.waiting and how == "line"
            img = between(self, old, card, (t - comes) / CHANGE, same)
            if card.sung and part > 0:
                # The line can start filling while it's still coming in.
                x = ease((t - comes) / CHANGE)
                down = coming_down(self, old, card, x, same)
                pink = between(self, old, card, (t - comes) / CHANGE, same)
                card.words.onto(pink, down, x, self.SINGING)
                for left, top, right, bottom in card.lyric.filled(card.top, min(part, 1)):
                    if right > left:
                        box = (left, top + down, right, bottom + down)
                        img.paste(pink.crop(box), box[:2])
        else:
            img = card.at(part)
        if card.waiting:
            self.count_in(img, card, t)
        if self.progress and how != "title":
            self.fill_track(img, t)
        left = self.duration - t
        if left < FADE and self.ending < math.inf:
            img = Image.blend(Image.new("RGB", (W, H)), img, ease(left / FADE))
        return img

    def count_in(self, img, card, t):
        start = next((b.start for b in self.blocks if b.start > t and (b.lyric or "").strip()), None)
        if start is not None:
            self.draw_count(img, card, start - t)

    def draw_count(self, img, card, left):
        """Three dots, going out one by one as the singing comes closer."""
        size, shown = 26, ease((COUNT + 0.5 - left) / 0.4)
        for n in range(COUNT):
            colour = tuple(round(a + (b - a) * still_on(n, left)) for a, b in zip(PLUM_UP, PINK))
            if shown > 0:
                mask = dot(size).point([round(v * shown) for v in range(256)])
                img.paste(colour, (round(W / 2 + (n - 1) * 56 - size / 2), round(card.dots - size / 2)), mask)

    def fill_track(self, img, t):
        x0, y0, x1, y1 = self.track()
        x = x0 + (x1 - x0) * min(t / self.duration, 1) if self.duration else x0
        draw = ImageDraw.Draw(img)
        draw.rounded_rectangle([x0, y0, max(x, x0 + BAR), y1 - 1], radius=BAR / 2, fill=PINK)
        img.paste(PINK, (round(x - 8), round((y0 + y1) / 2 - 8)), dot(16))


class SideTitle:
    """A big title down the left, with Mike beside it."""

    ROW = 1.18

    def big_title(self, card, room, label, colours, quiet):
        fonts, name, by = self.fonts, self.meta.get("title", ""), credit(self.meta)
        size = 11.4 * CQW
        while True:
            font = Type(fonts.words, size, 800)
            rows = font.wrap(name, room)
            if size < 60 or (len(rows) <= 3 and all(font.width(text) <= room for _, text in rows)):
                break
            size *= 0.94
        # Sinhala reaches further above and below the line.
        row = size * (self.ROW if name.isascii() else 1.25)
        named = fonts.credit.wrap(by, room)
        under = fonts.credit.size * 1.4
        y = (H - fonts.label.size * 1.7 - 24 - row * len(rows) - 20 - under * len(named)) / 2
        label(y)
        y += fonts.label.size * 1.7 + 24
        words, seen = len(name.split()), 0
        for _, text in rows:
            for match in re.finditer(r"\S+\s*", text):
                font.draw(card.extra, EDGE_IN + font.width(text[:match.start()]), y + font.baseline(row),
                          match.group(0).rstrip(), colours(seen, words))
                seen += 1
            y += row
        y += 20
        for _, text in named:
            fonts.credit.draw(card.extra, EDGE_IN, y + fonts.credit.baseline(under), text, quiet)
            y += under


EDGE_IN = 6.25 * CQW       # where words start, in the looks that have them on the left


class BigWords(SideTitle, Movie):
    """The song goes up the left side, with the line to sing the biggest."""

    GROUND = PLUM
    LYRIC = {"room": 0.66 * W, "left": EDGE_IN, "smallest": 0.5, "tallest": 0.52 * H}
    TRAVEL = 120
    BAR = 15
    FOOT = 0.89 * H            # nothing but the song's name goes below this

    def __init__(self, blocks, meta, bg, fonts, *args, **kwargs):
        fonts.lyric = fonts.lyric.sized(8.1 * CQW)
        super().__init__(blocks, meta, bg, fonts, *args, **kwargs)

    def with_title(self, bg):
        img, big = bg.copy(), mike("mike-on-dark", 950)
        img.paste(big, (W - 80 - big.width, 70), big)
        return img

    def with_foot(self, bg):
        img, by, small = bg.copy(), self.fonts.section, mike("mike-on-dark", 590)
        img.paste(small, (W - 100 - small.width, H - 45 - small.height), small)
        words = " · ".join(x for x in (self.meta.get("title"), credit(self.meta)) if x)
        by.draw(ImageDraw.Draw(img), EDGE_IN, H - 75, by.shorten(words, self.LYRIC["room"]), MUTED)
        return img

    def back(self, section):
        if section not in self.backs:
            img, font = self.foot.copy(), self.fonts.section
            font.draw(ImageDraw.Draw(img), EDGE_IN, 118, font.shorten(section, self.LYRIC["room"]), TURMERIC)
            self.backs[section] = img
        return self.backs[section]

    def arrange_title(self, card):
        label = self.fonts.label
        self.big_title(card, 1000, lambda y: label.draw(card.extra, EDGE_IN, y + label.baseline(label.size * 1.7), "Karaoke", TURMERIC),
                       lambda n, words: PINK if words > 1 and n == words - 1 else COCONUT, MUTED)

    def following(self, n, count):
        """The lines to sing after this one. One with no time yet is as far as we know."""
        out = []
        while len(out) < count:
            if n >= 0 and self.lines[n].then:
                out.append(self.lines[n].then)
                break
            n = next((k for k in range(n + 1, len(self.lines)) if (self.lines[k].lyric or "").strip()), None)
            if n is None:
                break
            out.append(self.lines[n])
        return out

    def arrange(self, card, cue):
        fonts, room, under = self.fonts, self.LYRIC["room"], SZ_NEXT * 1.5
        above = card.lyric.above if card.lyric else 0
        after = [line.lyric.strip() for line in self.following(card.n, 2)]
        if card.waiting:
            fonts.section.draw(card.extra, EDGE_IN, 118, "Up next", TURMERIC)
            card.top = min(558, self.FOOT - card.height + above) - above
            card.number = (min(330, card.top + above - 165), 150)
            after = after[1:]
        else:
            before = next((line.lyric.strip() for line in reversed(self.lines[:max(card.n, 0)]) if (line.lyric or "").strip()), "")
            fonts.next.draw(card.extra, EDGE_IN, 178 + fonts.next.baseline(under), fonts.next.shorten(before, room), SUNG_DIM)
            card.top = 382 - above if above else 300
        y = card.top + card.height + 34
        for text, colour in zip(after, (DIM,) if card.waiting else (MUTED, DIM)):
            rows = fonts.next.wrap(text, room)
            if y + under * len(rows) > self.FOOT:
                break
            for _, row in rows:
                fonts.next.draw(card.extra, EDGE_IN, y + fonts.next.baseline(under), row, colour)
                y += under
            y += 12

    def draw_count(self, img, card, left):
        """3, 2, 1, each settling into place."""
        size, top = card.number
        number = math.ceil(left)
        if not 1 <= number <= COUNT or size < 60:
            return
        x = ease((number - left) / 0.2)
        font, ink = Type(self.fonts.words, size * 1.15, 800), Ink()
        font.draw(ink, EDGE_IN - 8, top + size * 0.9, str(number), TURMERIC)
        ink.onto(img, 24 * (1 - x), x * min(1, (left - number + 1) / 0.12))

    def fill_track(self, img, t):
        if self.duration:
            ImageDraw.Draw(img).rectangle([0, H - self.BAR, W * min(t / self.duration, 1), H], fill=PINK)


class Sunny(SideTitle, Movie):
    """Bright yellow. Mike goes along his cable as the song does."""

    GROUND = TURMERIC
    WORDS = WAITING = CHORDS_ONLY = PLUM
    SINGING = {PLUM: DEEP}
    HIGH, LOW = 250, 755       # the line and what's next go between these
    LYRIC = {"tags": True, "tallest": LOW - HIGH - GAP - SZ_NEXT * 1.5}
    MIKE = 160

    def __init__(self, blocks, meta, bg, fonts, *args, **kwargs):
        fonts.lyric = fonts.lyric.sized(7.5 * CQW)
        self.cable = self.cable_line()
        super().__init__(blocks, meta, bg, fonts, *args, **kwargs)

    @staticmethod
    def cable_line():
        """(how high it is at each x, its shape)"""
        curves = [((0, 96), (160, 40), (320, 150), (480, 96)), ((480, 96), (640, 42), (800, 40), (960, 96)),
                  ((960, 96), (1120, 152), (1200, 130), (1280, 80))]
        points = [tuple(1.5 * sum(w * p[axis] for w, p in zip(((1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3), curve)) for axis in (0, 1))
                  for curve in curves for u in (k / 200 for k in range(201))]
        highs, k = [], 0
        for x in range(W + 1):
            while k < len(points) - 1 and points[k][0] < x:
                k += 1
            highs.append(840 + points[k][1])
        shape = Image.new("L", (W * 3, 240 * 3))
        ImageDraw.Draw(shape).line([(x * 3, y * 3) for x, y in points], fill=255, width=54, joint="curve")
        return highs, shape.resize((W, 240), Image.LANCZOS)

    def with_title(self, bg):
        img, big = bg.copy(), mike("mike-large", 1130)
        img.paste(big, (W - 60 - big.width, 100), big)
        return img

    def with_foot(self, bg):
        img, name = bg.copy(), self.fonts.name
        text = name.shorten(self.meta.get("title", ""), 0.36 * W)
        name.draw(ImageDraw.Draw(img), W - EDGE - name.width(text), 54 + name.baseline(name.size * 1.6), text, PLUM)
        if self.progress:
            img.paste(CABLE, (0, 840), self.cable[1])
        return img

    def back(self, section):
        if section not in self.backs:
            img, font = self.foot, self.fonts.section
            if section:
                img = img.copy()
                ink, tall, text = Ink(), font.size * 1.6, font.shorten(section, 0.3 * W)
                ink.pill([EDGE, 54, EDGE + font.width(text) + font.size * 1.6, 54 + tall], PLUM)
                font.draw(ink, EDGE + font.size * 0.8, 54 + font.baseline(tall), text, TURMERIC)
                ink.onto(img)
            self.backs[section] = img
        return self.backs[section]

    def arrange_title(self, card):
        self.big_title(card, 1000, lambda y: card.pill(self.fonts.label, "Karaoke", y, PLUM, TURMERIC, EDGE_IN),
                       lambda n, words: DEEP if words > 1 and n == 0 else PLUM, PLUM)

    def arrange(self, card, cue):
        font, under = self.fonts.next, SZ_NEXT * 1.5
        text = "Up next" if card.waiting else cue.lyric.strip() if cue else ""
        # One row, or it would be in Mike's way.
        if font.width(text) > ROOM:
            font = font.sized(font.size * max(0.7, ROOM / font.width(text)))
            text = font.shorten(text, ROOM)
        card.top = max(self.HIGH, (self.HIGH + self.LOW - card.height - GAP - under) / 2)
        font.draw(card.extra, (W - font.width(text)) / 2, card.top + card.height + GAP + font.baseline(under), text, BROWN)

    def draw_count(self, img, card, left):
        """Three Mikes, going out one by one."""
        shown = ease((COUNT + 0.5 - left) / 0.4)
        one = mike("mike-large", round(min(230, card.line_top - 95)))
        for n in range(COUNT):
            if shown > 0:
                one_now = faded(one, shown * (0.25 + 0.75 * still_on(n, left)))
                img.paste(one_now, (round(W / 2 + (n - 1) * one.width * 1.35 - one.width / 2), 70), one_now)

    def fill_track(self, img, t):
        highs, shape = self.cable
        x = round(75 + (W - 150) * (min(t / self.duration, 1) if self.duration else 0))
        img.paste(PLUM, (0, 840), shape.crop((0, 0, x - 12, 240)))
        small = mike("mike-large", self.MIKE)
        img.paste(small, (round(x - small.width * 0.4), round(highs[x] - self.MIKE + 12)), small)


# The studio offers these by name, and a sheet's `look:` is one of them.
LOOKS = {"stage": Movie, "big-words": BigWords, "sunny": Sunny}


def make_movie(blocks, meta, fonts, duration, sheet_dir, look=None, background=None, scrim=None, **options):
    """Only the stage has a background to choose."""
    look = LOOKS.get((look or meta.get("look") or "").strip().lower(), Movie)
    if look is Movie:
        background = background or meta.get("background")
        return Movie(blocks, meta, resolve_bg(background, sheet_dir, scrim), fonts, duration, logo=not is_stage(background), **options)
    return look(blocks, meta, Image.new("RGB", (W, H), look.GROUND), fonts, duration, **options)


# --------------------------------------------------------------------- main


def audio_duration(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", path],
        capture_output=True, text=True, check=True,
    )
    return float(out.stdout.strip())


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sheet", help="song sheet (.txt)")
    ap.add_argument("-o", "--output", default="lyric-video.mp4")
    ap.add_argument("-a", "--audio", help="audio file (default: track.mp3 beside the sheet)")
    ap.add_argument("--fps", type=int, default=FPS)
    ap.add_argument("--lyric-font", help="font file for the words")
    ap.add_argument("--chord-font", help="font file for the chords")
    ap.add_argument("--no-progress", action="store_true", help="hide the progress bar")
    ap.add_argument("--no-up-next", action="store_true", help="don't show the next line just before the singing starts")
    ap.add_argument("--look", choices=LOOKS, help="how the movie looks (default: the sheet's, or stage)")
    ap.add_argument("--background", help="preset name or image path "
                                         f"(presets: {', '.join(BG_PRESETS)})")
    ap.add_argument("--scrim", type=float,
                    help=f"how much to darken an image background, 0-1 (default {SCRIM}, or 0 for {STAGE})")
    ap.add_argument("--preview", type=float, metavar="SECONDS",
                    help="render only the first N seconds")
    args = ap.parse_args()

    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"{tool} not found on PATH")

    meta, blocks = parse_sheet(args.sheet)
    if not blocks:
        sys.exit("No timed lines found. Each line needs a [m:ss] stamp — see the template.")

    audio = args.audio or os.path.join(os.path.dirname(os.path.abspath(args.sheet)), "track.mp3")
    if not os.path.exists(audio):
        sys.exit(f"Audio file not found: {audio}")

    duration = audio_duration(audio)
    shown = min(duration, args.preview) if args.preview else duration
    movie = make_movie(blocks, meta, Fonts(args.lyric_font, args.chord_font), duration,
                       os.path.dirname(os.path.abspath(args.sheet)), args.look, args.background, args.scrim,
                       up_next=not args.no_up_next, progress=not args.no_progress)

    total = math.ceil(shown * args.fps)
    print(f"Rendering {total} frames at {args.fps} fps ...")
    encoder = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(args.fps), "-i", "-",
         "-i", audio, "-map", "0:v", "-map", "1:a",
         # Said outright, or players show the pink and plum a little off.
         "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,"
                "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv",
         "-c:v", "libx264", "-preset", "medium", "-crf", "18",
         "-c:a", "aac", "-b:a", "320k",
         "-t", str(shown), "-movflags", "+faststart",
         args.output],
        stdin=subprocess.PIPE,
    )
    try:
        for n in range(total):
            t = n / args.fps
            encoder.stdin.write(movie.frame(t).tobytes())
            if n % (args.fps * 2) == 0:
                print(f"  {t:6.1f}s / {shown:.1f}s", flush=True)
        encoder.stdin.close()
    except BrokenPipeError:
        pass                            # it stopped, and has said why
    except BaseException:
        encoder.kill()
        raise
    if encoder.wait():
        sys.exit("ffmpeg could not make the video.")

    size = os.path.getsize(args.output) / 1e6
    print(f"\nWrote {args.output}  ({size:.1f} MB, {shown:.0f}s, {len(blocks)} lines)")


if __name__ == "__main__":
    main()
