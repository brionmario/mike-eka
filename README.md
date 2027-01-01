<p align="center">
  <img src="brand/github/banner.svg" alt="Mike Eka, මයික් එක" width="100%">
</p>

<p align="center">
  <b>Sinhala karaoke for your party.</b><br>
  Big lyrics, chords on top, and no vocals in the way.<br>
  <i>මයික් එක ගන්න, සිංදුවක් කියන්න</i>
</p>

<p align="center">
  <a href="#get-started">Get started</a> ·
  <a href="docs/studio.md">Studio guide</a> ·
  <a href="docs/command-line.md">Command line</a> ·
  <a href="frontend/README.md">Publishing and song requests</a>
</p>

![A song on the party screen, with chords above the Sinhala lyrics](docs/images/party.png)

Mike Eka (මයික් එක, "the mic") has two parts: a **party screen** to sing from,
and a **studio** that turns a recording into a karaoke track.

## What it does

**At the party**

- Lyrics fill in as you sing, with chords above them for whoever has the guitar.
- Drag or click the bar under the words to skip ahead or back, or use <kbd>←</kbd> <kbd>→</kbd>.
- Pick songs, choose who sings each one, and pass the mic when it's their turn.
- **Up next** shows the next line just before the singing starts, after an intro or a break.
- Search in Sinhala or English, and request songs that aren't there yet.
- Songs without timing show their words on a page, and anyone can help time them.

**In the studio**

- Takes the vocals out of a file or a link, on your own computer.
- Paste a chord sheet or plain words, and it sorts out chords and sections.
- Tap <kbd>Enter</kbd> as each line starts to time the words, or let **Auto time**
  have a first go.
- Exports a karaoke movie in one of three looks.

Works with Sinhala and Latin text. Sinhala vowel signs are shaped properly,
in videos too.

| Pass the mic | The studio |
|---|---|
| ![The screen that calls up the next singer](docs/images/pass-the-mic.png) | ![The studio, with timed words and a waveform](docs/images/studio.png) |

## Get started

You need a Mac with [Homebrew](https://brew.sh) and Node.js 22 or newer.

**1. Install the converter.** This adds `ffmpeg`, `deno` and `python@3.12`, and
sets up [Demucs](https://github.com/adefossez/demucs) and
[yt-dlp](https://github.com/yt-dlp/yt-dlp) in `backend/.venv`. It takes a while
the first time. You can skip it if you only want the party screen.

```bash
./backend/setup.sh
```

**2. Install the apps and start everything.** <kbd>Ctrl</kbd><kbd>C</kbd> stops
it. After that, `npm start` is enough, with `npm ci` again after an update.

```bash
cd frontend
npm ci
npm start
```

| | |
|---|---|
| Party | <http://localhost:4173> |
| Studio | <http://localhost:4174> |

A demo song is included, so there's something to sing straight away.

The published site has both too, but its studio has no converter: see
[the frontend guide](frontend/README.md#publish).

If YouTube links stop working, run `./backend/setup.sh` again. YouTube changes
often, and this updates the downloader.

## Guides

- [The studio](docs/studio.md): adding songs, timing words, shortcuts
- [The command line](docs/command-line.md): the scripts, song sheet format and
  video options
- [The frontend](frontend/README.md): publishing the site and how a requested
  song gets in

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
    timing.py         finding when each line is sung
    videos.py         video export
    renderer.py       draws the video
  tests/
  server.py           the converter's server
  setup.sh            one-time install
  separate_vocals.sh  strip vocals from a link or file
  render.sh           song sheet -> video

frontend/             the screens, in Next.js
  apps/web/           the party site for GitHub Pages
  apps/studio/        the studio
  packages/shared/    what both use
  tools/              one-time GitHub setup

songs/                a folder for each song
  <song>/words.txt    the words, chords and times
  <song>/track.mp3    the karaoke track
  <song>/song.json    title and permission, if it's on the site
  _template.txt       the format of words.txt, documented
videos/               rendered videos
backgrounds/          background images
brand/                logo, fonts, thumbnails, YouTube and GitHub art
docs/                 guides to the studio and the command line
```

## Tests

```bash
backend/.venv/bin/python -m unittest discover -s backend/tests -t .
```

```bash
cd frontend && npm test
```

## Using other people's songs

Only convert songs you have permission to use. Karaoke tracks and videos made
from commercial recordings are derivative works: publishing or sharing them
needs a licence from the rights holder. The site only publishes songs that have
a `permission` note, and git ignores every recording you don't add on purpose.
