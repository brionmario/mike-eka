#!/usr/bin/env python3
"""
Render a lyrics + chords video from a song sheet and an audio track.

    ./backend/render.sh songs/my-song.txt

The song sheet supplies the words and chords; this script handles timing,
layout, chord alignment and encoding. See songs/_template.txt for the format.
"""

import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile

try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    sys.exit("Pillow is required:  pip install pillow")

try:
    from . import upnext
except ImportError:  # run as a program, by render.sh and videos.py
    import upnext

# ---------------------------------------------------------------- appearance

W, H = 1920, 1080
FPS = 10

# Background presets. The studio reads this table for its picker.
BG_PRESETS = {
    "dusk":     ((14, 17, 26), (28, 24, 42)),
    "midnight": ((5, 8, 17), (13, 27, 46)),
    "ember":    ((26, 15, 10), (46, 21, 8)),
    "forest":   ((6, 20, 15), (15, 42, 30)),
    "plum":     ((19, 10, 28), (42, 16, 51)),
    "mono":     ((16, 16, 16), (28, 28, 28)),
}
DEFAULT_BG = "dusk"

COL_LYRIC = (248, 248, 252)
COL_CHORD = (255, 196, 92)
COL_NEXT = (132, 136, 158)
COL_HEADER = (96, 100, 122)
COL_BAR = (255, 196, 92)
COL_BAR_BG = (48, 50, 66)
COL_MARK = (120, 190, 255)
COL_CUE = (52, 48, 76)
COL_WAITING = (178, 182, 206)

SZ_LYRIC = 86
SZ_CHORD = 46
SZ_NEXT = 46
SZ_NEXT_CHORD = 30
SZ_HEADER = 34
SZ_MARK = 110

# Fonts: Sinhala Sangam MN covers Sinhala and Latin; chords are ASCII so they
# get a separate Latin face. Override with --lyric-font / --chord-font.
DEFAULT_LYRIC_FONT = "/System/Library/Fonts/Supplemental/Sinhala Sangam MN.ttc"
DEFAULT_CHORD_FONT = "/System/Library/Fonts/Supplemental/Futura.ttc"
FALLBACK_FONTS = [
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/Library/Fonts/Arial.ttf",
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
    def __init__(self, start, chords, lyric, mark):
        self.start = start
        self.chords = chords        # raw chord line, column-aligned to lyric
        self.lyric = lyric
        self.mark = mark            # section marker, e.g. "Chorus"
        self.end = None
        self.then = None            # the next line to sing, where it has no time


def parse_time(s):
    """'1:23.5', '83.5' or '1:23' -> seconds."""
    s = s.strip()
    if ":" in s:
        mins, _, secs = s.partition(":")
        return int(mins) * 60 + float(secs)
    return float(s)


def is_chord_line(line):
    toks = line.split()
    # "-" holds the chord before it for another bar.
    return any(t != "-" for t in toks) and all(t == "-" or CHORD_RE.match(t) for t in toks)


def timed_blocks(every):
    """Lines with no time yet stay out of the video, except as what's next."""
    lines = upnext.timed_lines([upnext.Line(b.start, b.mark, b.lyric, b.chords) for b in every])
    blocks = []
    for line in lines:
        block = Block(line.t, line.chords, line.lyric, line.section or None)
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

        stamp = re.match(r"^\s*\[([0-9:.]+|--:--)\]\s*(.*)$", line)
        if stamp:
            if pending:
                blocks.append(pending)
            untimed = stamp.group(1) == "--:--"
            pending = Block(None if untimed else parse_time(stamp.group(1)), None, None, stamp.group(2).strip() or None)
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


def load_font(path, size, label):
    for candidate in [path] + FALLBACK_FONTS:
        if candidate and os.path.exists(candidate):
            try:
                return ImageFont.truetype(candidate, size)
            except OSError:
                continue
    sys.exit(f"Could not load a font for {label} (tried {path})")


def text_w(draw, s, font):
    if not s:
        return 0
    return draw.textlength(s, font=font)


def credit(meta):
    """Who to name under the title: the original singer, the cover artist, or both."""
    cover = meta.get("cover")
    # Not "·" as on the screens: the Sinhala font has no such sign.
    return ", ".join(x for x in (meta.get("artist"), cover and f"cover by {cover}") if x)


def face(s, latin, sinhala):
    """The font for a label. The chord font has no Sinhala, so that takes the lyric one."""
    return sinhala.font_variant(size=latin.size) if re.search("[\u0d80-\u0dff]", s) else latin


def fit(draw, s, font, room=W - 144):
    """The font, made smaller if the line wouldn't fit across the picture."""
    wide = text_w(draw, s, font)
    return font if wide <= room else font.font_variant(size=int(font.size * room / wide))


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


def resolve_bg(spec, sheet_dir, scrim=0.55):
    """A preset name, or an image path — anything else falls back to dusk."""
    spec = (spec or DEFAULT_BG).strip()

    if spec.lower() in BG_PRESETS:
        return gradient_bg(*BG_PRESETS[spec.lower()])

    # Image: try as given, relative to the sheet, then in backgrounds/.
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    for cand in (spec,
                 os.path.join(sheet_dir, spec),
                 os.path.join(root, "backgrounds", spec)):
        if cand and os.path.isfile(cand):
            try:
                img = cover_fit(Image.open(cand).convert("RGB"))
            except OSError as exc:
                print(f"  background {spec!r} could not be read ({exc}); "
                      f"using {DEFAULT_BG}")
                break
            # Darken it so the lyric stays readable over any photo.
            if scrim > 0:
                veil = Image.new("RGB", (W, H), (0, 0, 0))
                img = Image.blend(img, veil, min(max(scrim, 0.0), 1.0))
            return img

    if spec.lower() != DEFAULT_BG:
        print(f"  unknown background {spec!r}; using {DEFAULT_BG}")
    return gradient_bg(*BG_PRESETS[DEFAULT_BG])


def draw_chord_row(draw, chord_line, lyric, lyric_x, y, lyric_font, chord_font):
    """Place each chord above the syllable sitting at its column."""
    if not chord_line:
        return
    for m in re.finditer(r"\S+", chord_line):
        col = m.start()
        prefix = lyric[:col] if lyric else ""
        # A chord past the end of the lyric trails after it.
        if lyric and col > len(lyric):
            prefix = lyric + " " * (col - len(lyric))
        x = lyric_x + text_w(draw, prefix, lyric_font)
        draw.text((x, y), m.group(0), font=chord_font, fill=COL_CHORD)


def render_block(bg, block, nxt, meta, fonts, cue=None):
    """One line's picture. `cue` is from up_next: with nothing to sing, the next
    line takes the middle, where it will be sung, and this passage's chords go
    under it. Without one, `nxt` is the block to show underneath."""
    img = bg.copy()
    draw = ImageDraw.Draw(img)
    f_lyric, f_chord, f_next, f_next_chord, f_header, f_mark = fonts

    f_section = block.mark and fit(draw, block.mark, face(block.mark, f_header, f_next), W * 0.4)
    header = " — ".join(x for x in (meta.get("title"), credit(meta)) if x)
    if header:
        room = W - 144 - (text_w(draw, block.mark, f_section) + 40 if block.mark else 0)
        draw.text((72, 56), header, font=fit(draw, header, face(header, f_header, f_next), room), fill=COL_HEADER)

    if block.mark:
        draw.text(
            (W - 72 - text_w(draw, block.mark, f_section), 56),
            block.mark,
            font=f_section,
            fill=COL_MARK,
        )

    ny = H / 2 + 150
    if cue and cue.big:
        block, passage = Block(None, cue.chords, cue.lyric, None), block
        nxt = None
        own = " ".join((passage.chords or "").split())
        if own:
            label = "Playing now   "
            f_own = fit(draw, own, f_chord, W - 144 - text_w(draw, label, f_header))
            x = (W - text_w(draw, label, f_header) - text_w(draw, own, f_own)) / 2
            draw.text((x, ny + 46), label, font=f_header, fill=COL_NEXT, anchor="ls")
            draw.text((x + text_w(draw, label, f_header), ny + 46), own, font=f_own, fill=COL_CHORD, anchor="ls")
    elif cue:
        nxt = Block(None, cue.chords, cue.lyric, cue.name)

    if block.lyric:
        f_lyric = fit(draw, block.lyric, f_lyric)
        lw = text_w(draw, block.lyric, f_lyric)
        lx = (W - lw) / 2
        ly = H / 2 - SZ_LYRIC / 2 - 40
        draw_chord_row(
            draw, block.chords, block.lyric, lx, ly - SZ_CHORD - 34, f_lyric, f_chord
        )
        draw.text((lx, ly), block.lyric, font=f_lyric, fill=COL_WAITING if cue and cue.big else COL_LYRIC)
    else:
        # Chords-only block: an intro, solo or break.
        label = block.chords.strip() if block.chords else "♪"
        f_mark = fit(draw, label, f_mark)
        draw.text(
            ((W - text_w(draw, label, f_mark)) / 2, H / 2 - SZ_MARK / 2 - 40),
            label,
            font=f_mark,
            fill=COL_CHORD,
        )

    if nxt is not None and nxt.lyric:
        name = f"{nxt.mark}   " if cue and nxt.mark else ""
        f_name = name and fit(draw, name, face(name, f_header, f_next), W * 0.3)
        nw = text_w(draw, name, f_name)
        f_next = fit(draw, nxt.lyric, f_next, W - 144 - nw)
        nx = (W - nw - text_w(draw, nxt.lyric, f_next)) / 2
        base = ny + f_next.getmetrics()[0]
        if name:
            draw.text((nx, base), name, font=f_name, fill=COL_MARK, anchor="ls")
        nx += nw
        draw_chord_row(
            draw, nxt.chords, nxt.lyric, nx, ny - SZ_NEXT_CHORD - 16, f_next, f_next_chord
        )
        draw.text((nx, base), nxt.lyric, font=f_next, fill=COL_NEXT, anchor="ls")

    return img


def draw_up_next(img, cue, fonts):
    """The label over a waiting line, with its countdown, then three dots."""
    draw = ImageDraw.Draw(img)
    latin, sinhala = fonts[1], fonts[2]
    ends = [("Up next", latin, COL_LYRIC)], [(f"in {cue.left}", latin, COL_CHORD)] if cue.left else []
    gap = 28
    room = W - 144 - 56 - sum(text_w(draw, s, font) + gap for part in ends for s, font, _ in part)
    middle = [(cue.name, fit(draw, cue.name, face(cue.name, latin, sinhala), room), COL_LYRIC)] if cue.name else []
    parts = [*ends[0], *middle, *ends[1]]
    wide = sum(text_w(draw, s, font) for s, font, _ in parts) + gap * (len(parts) - 1)
    x = (W - wide) / 2
    draw.rounded_rectangle([x - 32, 196, x + wide + 32, 268], radius=36, fill=COL_CUE)
    for s, font, colour in parts:
        draw.text((x, 248), s, font=font, fill=colour, anchor="ls")
        x += text_w(draw, s, font) + gap
    for k in range(3 if cue.dots else 0):
        x = W / 2 + (k - 1) * 72
        draw.ellipse([x - 20, H - 218, x + 20, H - 178], fill=COL_CHORD if k >= 3 - cue.dots else COL_BAR_BG)
    return img


def draw_progress(img, frac):
    draw = ImageDraw.Draw(img)
    x0, x1 = 72, W - 72
    y = H - 84
    draw.rounded_rectangle([x0, y, x1, y + 8], radius=4, fill=COL_BAR_BG)
    if frac > 0:
        draw.rounded_rectangle(
            [x0, y, x0 + (x1 - x0) * min(frac, 1.0), y + 8], radius=4, fill=COL_BAR
        )
    return img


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
    ap.add_argument("-a", "--audio", help="audio file (overrides the sheet's 'audio:')")
    ap.add_argument("--fps", type=int, default=FPS)
    ap.add_argument("--lyric-font", default=DEFAULT_LYRIC_FONT)
    ap.add_argument("--chord-font", default=DEFAULT_CHORD_FONT)
    ap.add_argument("--no-progress", action="store_true", help="hide the progress bar")
    ap.add_argument("--no-up-next", action="store_true", help="don't show the next line during intros and breaks")
    ap.add_argument("--background", help="preset name or image path "
                                         f"(presets: {', '.join(BG_PRESETS)})")
    ap.add_argument("--scrim", type=float, default=0.55,
                    help="how much to darken an image background, 0-1")
    ap.add_argument("--preview", type=float, metavar="SECONDS",
                    help="render only the first N seconds")
    args = ap.parse_args()

    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"{tool} not found on PATH")

    meta, blocks = parse_sheet(args.sheet)
    if not blocks:
        sys.exit("No timed lines found. Each line needs a [m:ss] stamp — see the template.")

    audio = args.audio or meta.get("audio")
    if not audio:
        sys.exit("No audio given. Use --audio or an 'audio:' line in the sheet.")
    audio = os.path.join(os.path.dirname(os.path.abspath(args.sheet)), audio) \
        if not os.path.isabs(audio) and not os.path.exists(audio) else audio
    if not os.path.exists(audio):
        sys.exit(f"Audio file not found: {audio}")

    duration = audio_duration(audio)
    if args.preview:
        duration = min(duration, args.preview)

    for i, b in enumerate(blocks):
        b.end = blocks[i + 1].start if i + 1 < len(blocks) else duration

    fonts = (
        load_font(args.lyric_font, SZ_LYRIC, "lyrics"),
        load_font(args.chord_font, SZ_CHORD, "chords"),
        load_font(args.lyric_font, SZ_NEXT, "next line"),
        load_font(args.chord_font, SZ_NEXT_CHORD, "next chords"),
        load_font(args.chord_font, SZ_HEADER, "header"),
        load_font(args.chord_font, SZ_MARK, "markers"),
    )

    bg = resolve_bg(
        args.background or meta.get("background"),
        os.path.dirname(os.path.abspath(args.sheet)),
        scrim=args.scrim,
    )
    title_card = Image.new("RGB", (W, H))
    title_card.paste(bg)
    tdraw = ImageDraw.Draw(title_card)
    header = meta.get("title", "")
    if header:
        font = fit(tdraw, header, fonts[0])
        tdraw.text(((W - text_w(tdraw, header, font)) / 2, H / 2 - 110),
                   header, font=font, fill=COL_LYRIC)
    sub = credit(meta)
    if sub:
        font = fit(tdraw, sub, fonts[2])
        tdraw.text(((W - text_w(tdraw, sub, font)) / 2, H / 2 + 20),
                   sub, font=font, fill=COL_NEXT)

    lines = [upnext.Line(b.start, b.mark, b.lyric, b.chords, b.then) for b in blocks]

    # One base image per block, reused across that block's frames.
    cache = {}
    total = int(duration * args.fps)
    tmp = tempfile.mkdtemp(prefix="lyricvid-")
    try:
        print(f"Rendering {total} frames at {args.fps} fps ...")
        for n in range(total):
            t = n / args.fps
            idx = None
            for i, b in enumerate(blocks):
                if b.start <= t < b.end:
                    idx = i
                    break
            cue = None if args.no_up_next else upnext.up_next(lines, t)
            waiting = bool(cue and cue.big)
            if idx is None and not waiting:
                base = title_card
            else:
                if (idx, waiting) not in cache:
                    block = blocks[idx] if idx is not None else Block(None, None, None, None)
                    nxt = blocks[idx + 1] if args.no_up_next and idx + 1 < len(blocks) else None
                    cache[idx, waiting] = render_block(bg, block, nxt, meta, fonts, cue)
                base = cache[idx, waiting]

            frame = base.copy()
            if waiting:
                draw_up_next(frame, cue, fonts)
            if not args.no_progress:
                draw_progress(frame, t / duration if duration else 0)
            frame.save(os.path.join(tmp, f"f{n:06d}.png"))
            if n % (args.fps * 15) == 0:
                print(f"  {t:6.1f}s / {duration:.1f}s", flush=True)

        print("Encoding ...")
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error",
             "-framerate", str(args.fps), "-i", os.path.join(tmp, "f%06d.png"),
             "-i", audio,
             "-c:v", "libx264", "-preset", "medium", "-crf", "18",
             "-pix_fmt", "yuv420p", "-r", "30",
             "-c:a", "aac", "-b:a", "320k",
             "-shortest", "-movflags", "+faststart",
             args.output],
            check=True,
        )
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    size = os.path.getsize(args.output) / 1e6
    print(f"\nWrote {args.output}  ({size:.1f} MB, {duration:.0f}s, {len(blocks)} lines)")


if __name__ == "__main__":
    main()
