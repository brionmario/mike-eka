# The command line

Everything the studio does is a script, and songs are plain files, so the two
are interchangeable. Each song has its own folder in `songs/`:

| File | What it is |
|---|---|
| `words.txt` | the song sheet: words, chords and times |
| `track.mp3` | the karaoke track |
| `original.mp3`, `vocals.mp3` | the song as it was, and the singer alone |
| `song.json` | what the site needs to publish it. Leave it out to keep a song to yourself |

`separate_vocals.sh` starts that folder for you, and the song then shows up in
the studio too.

```bash
./backend/separate_vocals.sh https://…                 # or a local file
./backend/separate_vocals.sh --best song.mp3           # fine-tuned model
./backend/render.sh songs/my-song                      # full video
./backend/render.sh songs/my-song --preview 45         # first 45s only
./backend/render.sh songs/my-song --background ember
```

## Song sheet format

```
title: Song Name
artist: Original singer
cover: Cover artist (optional, if someone else sings it)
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

`[0:11 1.4x]` fills the highlight on the party screen 1.4 times as fast as usual,
from `0.5x` to `3x`. Videos have no highlight, so they ignore it.

Chords with no lyric under them become an instrumental card (intro, solo,
break). Text after the `[m:ss]` is a section label. Lines starting with `#`
are ignored. `songs/_template.txt` has the whole thing written out.

## Backgrounds

Presets: `dusk` `midnight` `ember` `forest` `plum` `mono`.

Any `.jpg` / `.png` / `.webp` in `backgrounds/` can be used by filename.
`--scrim 0.0`–`1.0` controls how much an image is darkened (default `0.55`).

## Renderer options

| Flag | Effect |
|---|---|
| `--preview N` | render only the first N seconds |
| `--background X` | preset name or image path |
| `--scrim N` | darkening over an image background, 0–1 |
| `--fps N` | frame rate (default 10) |
| `--no-progress` | hide the progress bar |
| `--lyric-font PATH` | override the lyric typeface |
| `--chord-font PATH` | override the chord typeface |

Run the scripts from the project root.
