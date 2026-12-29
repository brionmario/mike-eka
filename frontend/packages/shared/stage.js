// Draws one sung line with each chord over its syllable.
import { chordsAt } from './sheet.js';

const make = (tag, cls, text = '') => {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
};

const SMALLEST = 0.6; // of the usual size. A longer line goes on more rows.

export function layOutLyric(now, line, withChords = true) {
  now.className = 'now';
  now.style.fontSize = '';
  const text = make('span', 'wipe', line.lyric);
  const lyric = make('div', 'lyric');
  lyric.append(text);
  const chords = withChords && line.chords;
  if (chords) now.classList.add('has-chords');
  now.replaceChildren(lyric);
  const room = now.parentNode.clientWidth * 0.94;
  const scale = room / lyric.offsetWidth;
  if (scale < 1) now.style.fontSize = `${parseFloat(getComputedStyle(now).fontSize) * Math.max(scale, SMALLEST)}px`;
  const rows = scale < SMALLEST;
  if (rows) {
    now.classList.add('rows');
    lyric.style.maxWidth = `${room}px`;
  }
  if (!chords) return;
  // Each chord sits over the syllable at its column, wherever that lands.
  const node = text.firstChild;
  const box = lyric.getBoundingClientRect();
  const range = document.createRange();
  let clear = -Infinity;
  let row = null;
  for (const { chord, column } of chordsAt(chords)) {
    const tag = make('span', 'chord', chord);
    lyric.append(tag);
    let start;
    if (rows) {
      // On the row its syllable went to.
      const at = Math.min(column, node.length - 1);
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      const spot = range.getBoundingClientRect();
      start = column < node.length ? spot.left : spot.right;
      if (row === null || spot.top - row > spot.height / 2) { row = spot.top; clear = 0; }
      tag.style.bottom = `${box.bottom - (spot.top + spot.height / 2) + parseFloat(getComputedStyle(now).fontSize) * 0.62}px`;
    } else {
      range.setStart(node, 0);
      range.setEnd(node, Math.min(column, node.length));
      start = column ? range.getBoundingClientRect().right : text.getBoundingClientRect().left;
    }
    const over = Math.max(0, column - node.length) * (rows ? tag.offsetWidth : box.height * 0.18);
    const left = Math.max(start - box.left + over, clear);
    tag.style.left = `${left}px`;
    clear = left + tag.offsetWidth + tag.offsetHeight * 0.2;
  }
}

// The next line to sing, from upNext(). When it's about to start it's alone in the
// middle, exactly where it will be sung. Otherwise it's the small line underneath.
export function showNext({ now, upcoming, label, section }, cue, line, withChords = true) {
  const big = !!cue?.big;
  label.hidden = !big;
  section.hidden = big;
  upcoming.textContent = big ? '' : cue?.lyric || '';
  if (!big) return;
  layOutLyric(now, cue, withChords); // with its chords, so it doesn't move when they show
  now.querySelectorAll('.chord').forEach((el) => el.remove());
  now.classList.add('waiting');
}
