// "Up next": the line to sing after this one, and how to show it.
//
// While there's nothing to sing it's the main thing on the screen, with a
// countdown. Under a line being sung it's the small preview. It only needs the
// current time, so pausing, seeking and changing the speed can't put it wrong.
// backend/services/upnext.py is the same rule for exported videos, and
// test/up-next.json holds both to the same answers.
import { activeLine } from './sheet.js';

const TITLE = 4; // seconds to show the song's title, if nothing starts sooner
const FLASH = 2; // not worth taking the title away for less
const COUNT_IN = 3; // the three dots take over from here

const sung = (l) => !!l.lyric.trim();

// `i` is the line it's on, or -1 before the first. Returns null after the last
// line to sing, or { line, lyric, chords, name, big, left, dots }:
//   line   its place in `lines`, or -1 if it has no time yet
//   name   the section it starts, if it does
//   big    nothing is being sung, so it goes in the middle
//   left   whole seconds until it starts
//   dots   how many of the three are left, in the last seconds
export function upNext(lines, t, i = activeLine(lines, t)) {
  const now = lines[i];
  let next = now?.then;
  let line = -1;
  let name = next?.section || '';
  if (!next) {
    line = lines.findIndex((l, j) => j > i && sung(l));
    if (line === -1) return null;
    next = lines[line];
    for (let j = line; j > i && !name; j--) name = lines[j].section.trim();
  }
  const timed = line !== -1 && next.t !== null;
  if (!timed) line = -1;
  const big = now ? !sung(now) : t >= TITLE && timed && next.t - TITLE >= FLASH;
  const wait = timed && !(now && sung(now)) ? next.t - t : Infinity;
  return {
    line, lyric: next.lyric.trim(), chords: next.chords, name, big,
    left: big && wait > COUNT_IN && wait < Infinity ? Math.ceil(wait) : null,
    dots: wait <= COUNT_IN ? Math.max(0, Math.ceil(wait)) : 0,
  };
}
