# The studio

![The studio: songs, timed words, a live preview and the timeline](images/studio.png)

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
| <kbd>[</kbd> <kbd>]</kbd> | fill the highlight slower or faster; while tapping, on the line you just tapped, and the next lines keep that speed |
| <kbd>⌫</kbd> | while tapping, undo the last change |
| <kbd>↑</kbd> <kbd>↓</kbd> | choose a line |
| <kbd>⌥</kbd><kbd>↑</kbd> / <kbd>⌥</kbd><kbd>↓</kbd> | move the whole section up or down |
| <kbd>←</kbd> <kbd>→</kbd> | move it 0.1 s, or 1 s with <kbd>⇧</kbd> |
| <kbd>⌘</kbd><kbd>S</kbd> / <kbd>⌘</kbd><kbd>Z</kbd> | save / undo |
| <kbd>?</kbd> | every shortcut |

The first conversion downloads the vocal remover's model, and so does the first
one with **Take longer for a cleaner result** (about 320 MB).
