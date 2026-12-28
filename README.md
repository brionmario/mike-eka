# Karaoke Video Maker

Turn any song into a karaoke track you can sing to — strip the vocals, put the
words and chords in, play it, and render a video when you want one.

Built for Sinhala and Latin text; Sinhala shaping (combining vowel signs) is
handled properly via HarfBuzz.

## Setup

```bash
./backend/setup.sh
```

Installs Homebrew deps (`ffmpeg`, `deno`, `python@3.12`) and builds a Python
virtualenv in `backend/.venv` with Demucs, yt-dlp and a shaping-enabled Pillow.
Takes a while the first time: Demucs pulls in PyTorch.

If YouTube links stop working, run it again. YouTube changes often, and this
updates the downloader.

## Run it

Once, and again after an update:

```bash
cd frontend && npm ci
```

Then:

```bash
cd frontend && npm start
```

The party is at <http://localhost:4173> and the studio at
<http://localhost:4174>. That one command starts both, and
<kbd>Ctrl</kbd><kbd>C</kbd> stops them. The **Studio** button is only there on
this computer. The published site has no studio in it.

If the setup hasn't been run, the party screen still works and the studio page
says what to run.

### Studio

An editing workspace: songs on the left, words in the middle, a live preview on
the right, the timeline along the bottom.

1. **Add song.** Drop in a file or paste a YouTube link. The vocals are taken
   out and the song appears in the list. Songs convert one at a time, and you
   can work on another meanwhile. Only use songs you have permission to convert.
   If it's a cover, name the **Original singer** and the **Cover artist**.
   You can paste the words, a chord sheet or both at the same time. They're
   saved straight away, so you can check them while the track is made. A `?`
   beside a line means its chords need a look.
   What you type stays if you reload the page, except for a chosen file.
2. **Paste words** copied from any page: a chord sheet, or plain Sinhala words.
   Chords, sections such as `Chorus` or `Verse 2`, and the title on top are
   worked out for you, and you check each line before it's used. In a passage
   with one chord on each line, `-` holds the chord for another bar, and 8 bars
   go on a line. If one version has chords and the other is in Sinhala, paste
   both, one after the other, and choose **Keep the chords**.
3. **Tap to time.** Press <kbd>T</kbd>, then <kbd>Space</kbd> to play, then
   <kbd>Enter</kbd> as each line starts. Switch to **Original** to hear the
   singer while you do it. Markers on the timeline can be dragged.
4. **Sing it** saves and opens the song on the party screen. **Export video**
   makes a file in `videos/`.

During an intro or a break, singers see **Up next**: the whole next line, where
it will be sung, with a countdown. Name the part in **Section** (`Chorus`,
`Verse 2`, `Interlude`) and its name shows too. A break needs a line of its own,
from **Add break**, timed to when the singing stops. Untick **Show up next** to
leave this out of a video.

Each section has a heading. Drag it by its grip, or use its arrows, to move the
whole section. **Sections only** hides the lines to make that easier. Times
belong to the recording, so a section keeps them only if the song still runs in
order; otherwise that section needs timing again, and **Undo** puts it back.
Lines above the first section name stay first.

**More** has two extras. **Import a subtitle file** fills in words and times
from an `.srt`, `.vtt` or `.lrc` file. **Export a subtitle file** downloads the
timed words as `.srt` to add to the video on YouTube. A caption lasts until the
next line or break, or 10 seconds at most.

| Key | Action |
|---|---|
| <kbd>Space</kbd> | play or pause |
| <kbd>T</kbd> | tap to time, on or off |
| <kbd>Enter</kbd> | while tapping, this line starts now; otherwise edit its words |
| <kbd>⌫</kbd> | while tapping, undo the last tap |
| <kbd>↑</kbd> <kbd>↓</kbd> | choose a line |
| <kbd>⌥</kbd><kbd>↑</kbd> / <kbd>⌥</kbd><kbd>↓</kbd> | move the whole section up or down |
| <kbd>←</kbd> <kbd>→</kbd> | move it 0.1 s, or 1 s with <kbd>⇧</kbd> |
| <kbd>⌘</kbd><kbd>S</kbd> / <kbd>⌘</kbd><kbd>Z</kbd> | save / undo |
| <kbd>?</kbd> | every shortcut |

The first conversion downloads the vocal remover's model, and so does the first
one with **Take longer for a cleaner result** (about 320 MB).

See `frontend/README.md` for publishing the site and how song requests work.

## The command line

Everything the studio does is a script, and song sheets are plain text, so the
two are interchangeable.

```bash
./backend/separate_vocals.sh https://…                 # or a local file
./backend/separate_vocals.sh --best song.mp3           # fine-tuned model
./backend/render.sh songs/my-song.txt                  # full video
./backend/render.sh songs/my-song.txt --preview 45     # first 45s only
./backend/render.sh songs/my-song.txt --background ember
```

### Song sheet format

```
title: Song Name
artist: Original singer
cover: Cover artist (optional, if someone else sings it)
audio: ../audio/Song Name - instrumental.mp3
background: dusk
---
[0:11] Verse 1
D              A       Bm
the words of the line
```

One block per line of the song: a `[m:ss]` stamp, an optional chord line, then
the lyric. **Leading spaces on the chord line matter** — each chord is drawn
above whatever syllable sits at its column.

`[--:--]` marks a line that has words but no time yet. The studio writes these,
and videos and the party screen leave them out.

Chords with no lyric under them become an instrumental card (intro, solo,
break). Text after the `[m:ss]` is a section label. Lines starting with `#`
are ignored. `songs/_template.txt` has the whole thing written out.

### Backgrounds

Presets: `dusk` `midnight` `ember` `forest` `plum` `mono`.

Any `.jpg` / `.png` / `.webp` in `backgrounds/` can be used by filename.
`--scrim 0.0`–`1.0` controls how much an image is darkened (default `0.55`).

### Renderer options

| Flag | Effect |
|---|---|
| `--preview N` | render only the first N seconds |
| `--background X` | preset name or image path |
| `--scrim N` | darkening over an image background, 0–1 |
| `--fps N` | frame rate (default 10) |
| `--no-progress` | hide the progress bar |
| `--lyric-font PATH` | override the lyric typeface |
| `--chord-font PATH` | override the chord typeface |

## Layout

```
backend/              the converter, only used on this computer
  api/                HTTP: routes and request checks, nothing else
  services/           one module per job, no HTTP
    separation.py     vocal removal
    downloads.py      fetching a link
    conversion.py     a song in, a track and a song sheet out
    jobs.py           the one-at-a-time queue
    sheets.py         song sheets
    subtitles.py      reading and writing subtitle files
    videos.py         video export
    renderer.py       draws the video
  tests/
  server.py           the converter's server
  setup.sh            one-time install
  separate_vocals.sh  strip vocals from a link or file
  render.sh           song sheet -> video

frontend/             the screens, in Next.js
  apps/web/           the party site for GitHub Pages
  apps/studio/        the studio, left out of the published site
  packages/shared/    what both use
  tools/              one-time GitHub setup

tracks/               the songs the party site publishes
songs/                song sheets, one per song
  _template.txt       the format, documented
audio/                instrumentals and vocal stems
videos/               rendered videos
backgrounds/          background images
brand/                logo, fonts, thumbnails, YouTube channel art and text
```

Run the scripts from the project root, e.g. `./backend/render.sh songs/my-song.txt`.

## Tests

```bash
backend/.venv/bin/python -m unittest discover -s backend/tests -t .
```

```bash
cd frontend && npm test
```

## Note

Separated stems and rendered videos of commercial recordings are derivative
works. Fine to keep and sing along to at home; publishing or distributing them
needs a licence from the rights holder.
