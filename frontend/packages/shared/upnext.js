// "Up next": the line to sing after this one, and how to show it.
//
// Just before the singing starts, after an intro or a break, it's the only thing
// on the screen. The rest of the time it's the small line underneath. It only
// needs the current time, so pausing and seeking can't put it wrong.
// backend/services/upnext.py is the same rule for exported videos, and
// test/up-next.json holds both to the same answers.
import { activeLine } from './sheet.js';

const SOON = 5; // seconds before a line starts
const TITLE = 2; // seconds to show the song's title first

const sung = (l) => !!l.lyric.trim();

// `i` is the line it's on, or -1 before the first. Returns null after the last
// line to sing, or { lyric, chords, big }. `big` means it's about to start, so
// it goes in the middle. A line with no time yet is never about to start.
export function upNext(lines, t, i = activeLine(lines, t)) {
  const now = lines[i];
  const next = now?.then || lines.find((l, j) => j > i && sung(l));
  if (!next) return null;
  const wait = next.t == null ? Infinity : next.t - t;
  const free = now ? !sung(now) : t >= TITLE;
  return { lyric: next.lyric.trim(), chords: next.chords, big: free && wait > 0 && wait <= SOON };
}
