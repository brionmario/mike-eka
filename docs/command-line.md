# The command line

Everything the studio does is a script, and song sheets are plain text, so the
two are interchangeable.

```bash
./backend/separate_vocals.sh https://…                 # or a local file
./backend/separate_vocals.sh --best song.mp3           # fine-tuned model
./backend/render.sh songs/my-song.txt                  # full video
./backend/render.sh songs/my-song.txt --preview 45     # first 45s only
./backend/render.sh songs/my-song.txt --background ember
```

## Song sheet format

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
