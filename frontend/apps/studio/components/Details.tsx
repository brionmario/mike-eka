'use client';

import { useLayoutEffect } from 'react';
import { activeLine, credit, singingTime, timedLines } from '@mike-eka/shared/sheet.js';
import { layOutLyric, showNext } from '@mike-eka/shared/stage.js';
import { upNext } from '@mike-eka/shared/upnext.js';
import { changed } from '@/lib/editor';
import { audio } from '@/lib/player';
import { PUBLIC } from '@/lib/published';
import { draw, s, type Line } from '@/lib/state';

export function Details() {
  const on = !!s.open;
  const field = (key: 'title' | 'artist' | 'cover') => ({ id: key, maxLength: 120, autoComplete: 'off', value: s[key], onChange: (e: { target: { value: string } }) => { s[key] = e.target.value; changed(); } });

  return (
    <aside className="panel details" id="details" aria-label="Preview and song details" inert={!on}>
      <Preview />
      <div className="scroll fields">
        <label>Title<input {...field('title')} /></label>
        <div className="pair">
          <label>Original singer<input {...field('artist')} /></label>
          <label title="If someone else sings this recording">Cover artist<input {...field('cover')} placeholder="If it’s a cover" /></label>
        </div>
        {!PUBLIC && <button className="b danger" id="delete" type="button" onClick={() => { s.deleting = true; draw(); }}>Delete song</button>}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- preview

// Drawn straight into the page on every frame, as on the party screen.
const $ = (id: string) => document.getElementById(id)!;
let drawn: string | null = null;

function Preview() {
  useLayoutEffect(() => {
    drawn = null;
    drawStage();
  });
  return (
    <div className="frame" aria-label="How it looks when sung">
      <p className="section" id="section" />
      <p className="part-next" id="part-next" hidden>Up next</p>
      <div className="now" id="now" />
      <p className="upcoming" id="upcoming" />
    </div>
  );
}

const make = (cls: string, ...kids: (Node | string)[]) => {
  const node = document.createElement('div');
  node.className = cls;
  node.append(...kids);
  return node;
};
const words = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text });

export function drawStage() {
  if (!audio || !document.getElementById('now')) return;
  // While it plays, the preview follows the song. Otherwise it shows your line.
  const timed = s.lines.filter((l): l is Line & { t: number } => l.t !== null).sort((a, b) => a.t - b.t);
  const named = timedLines(s.lines); // the same lines, each section named even if its first line has no time
  const live = !audio.paused;
  const at = activeLine(timed, audio.currentTime);
  const line: Line | undefined = live ? timed[at] : s.lines[s.sel];
  const order: Line[] = live ? timed : s.lines;
  const i = line ? order.indexOf(line) : -1;
  // Paused on a line, it looks as it does when that line starts.
  const time = live || (line && line === timed[at]) ? audio.currentTime : line?.t ?? Infinity;
  const cue = line || live ? upNext(live ? named : s.lines, time, i) : null;
  const key = `${live}:${i}:${!!cue?.big}`;
  const now = $('now');
  if (key !== drawn) {
    drawn = key;
    let section = '';
    for (let j = i; j >= 0 && !section; j--) section = (live ? named : order)[j].section;
    $('section').textContent = section;
    showNext({ now, upcoming: $('upcoming'), label: $('part-next'), section: $('section') }, cue, line);
    if (cue?.big) { /* the next line is there already */ } else if (line?.lyric.trim()) layOutLyric(now, line);
    else {
      now.className = 'now';
      now.style.fontSize = '';
      now.replaceChildren(...(line ? [make('break', line.chords.trim() || '♪')] : s.open ? [make('title-card', words('b', s.title), words('small', credit(s)))] : []));
    }
    document.querySelector('#rows .playing')?.classList.remove('playing');
    if (live && line) document.querySelector(`#rows [data-line="${s.lines.indexOf(line)}"]`)?.classList.add('playing');
  }
  const wipe = now.querySelector<HTMLElement>('.wipe');
  if (wipe && live && line && !cue?.big) {
    const end = timed[at + 1] ? timed[at + 1].t : audio.duration || line.t! + 10;
    wipe.style.setProperty('--p', `${Math.min(100, ((audio.currentTime - line.t!) / singingTime(line, end)) * 100).toFixed(1)}%`);
  }
}
