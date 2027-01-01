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
   worked out for you, and you check each line before it's used. If the words have
   no section names, choose **Add section** at the top or after a blank line, or
   start one at any other line from the list beside it. If blank lines or a
   repeated part show where the sections are, it offers to fill them in, with an
   **Intro** on top if the words don't have one. A repeat that's cut short, such
   as `First few words..../`, or a heading with nothing under it, gets its full
   words. **Put back** undoes that. In a passage
   with one chord on each line, `-` holds the chord for another bar, and 8 bars
   go on a line. If one version has chords and the other is in Sinhala, paste
   both, one after the other, and choose **Keep the chords**.
3. **Tap to time.** Press <kbd>T</kbd>, then <kbd>Space</kbd> to play, then
   <kbd>Enter</kbd> as each line starts. Switch to **Original** to hear the
   singer while you do it. Markers on the timeline can be dragged.
   Or press **Auto time** to have it done for you in a few seconds. It listens to
   the singer alone, so the song needs its `vocals.mp3`, which every song with the
   vocals taken out here has. It goes by where the singing starts and by lines that
   come back, not by the words themselves, so play it back and fix any that are
   off. It works best when every repeat is written out as it's sung. If you've
   timed some lines already, you can keep those.
4. **Sing it** saves and opens the song on the party screen. **Export movie**,
   beside it, makes an MP4 in `videos/`. Pick a look: **Stage** is the party
   screen, **Big words** has the song going up the side, and **Sunny** is bright
   yellow. Each song remembers its own. You can try the first 15 seconds before
   making the whole song. Only **Stage** has a background to change.

In the last 5 seconds before the singing starts, after an intro or a break,
singers see only **Up next** and the line that's coming. A break needs a line of
its own, from **Add break**, timed to when the singing stops. Untick **Show up
next** to leave this out of a movie.

**Add section** names a part of the song. A verse, pre-chorus, chorus or bridge
starts at the chosen line. An intro, interlude, solo or outro gets a line of its
own below it, and an intro goes at the top. A section runs until the next one, and
you can type any other name in the **Section** column.

Each section has a heading. Use its arrows to move the whole section. **Sections only** hides the lines to make that easier. Times
belong to the recording, so a section keeps them only if the song still runs in
order; otherwise that section needs timing again, and **Undo** puts it back.
Lines above the first section name stay first.

If a section is sung twice in a row but the words have it once, press **Repeat**
on its heading. The copy goes before or after it, wherever the song has more room,
and **Auto time** can then find its times and leave the others alone.

To put words right in a song that has times already, paste all of them again and
choose **Update them**. Lines that are still there keep their times, chords and
sections, and only new lines need timing.

Drag a line by the grip on its left, beside its number. Drop it above a heading
to end the section before it, or below the heading to start that section. A section
keeps its name when a line leaves, but a section's only line, such as a break,
takes the name with it. Its time follows the same rule as a section's.

**Delete song**, under the song's details, asks first, then moves the song's whole
folder to the Trash. Undo can't bring it back, but you can put it back from the
Trash. Movies in `videos/` stay.

**More** can give every line the same fill speed, or download the song sheet: a
text file with the lyrics, chords and times.

| Key | Action |
|---|---|
| <kbd>Space</kbd> | play or pause |
| <kbd>T</kbd> | tap to time, on or off |
| <kbd>Enter</kbd> | while tapping, this line starts now; otherwise edit its words |
| <kbd>[</kbd> <kbd>]</kbd> | fill the highlight slower or faster; while tapping, on the line you just tapped, and the next lines keep that speed |
| <kbd>⌫</kbd> | while tapping, undo the last change |
| <kbd>↑</kbd> <kbd>↓</kbd> | choose a line |
| <kbd>⌥</kbd><kbd>↑</kbd> / <kbd>⌥</kbd><kbd>↓</kbd> | move the whole section up or down |
| <kbd>⌥</kbd><kbd>⇧</kbd><kbd>↑</kbd> / <kbd>⌥</kbd><kbd>⇧</kbd><kbd>↓</kbd> | move the chosen line up or down |
| <kbd>←</kbd> <kbd>→</kbd> | move it 0.1 s, or 1 s with <kbd>⇧</kbd> |
| <kbd>⌘</kbd><kbd>S</kbd> / <kbd>⌘</kbd><kbd>Z</kbd> | save / undo |
| <kbd>?</kbd> | every shortcut |

The first conversion downloads the vocal remover's model, and so does the first
one with **Take longer for a cleaner result** (about 320 MB).
