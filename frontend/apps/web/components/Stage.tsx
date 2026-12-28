'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { activeLine, credit, singingTime } from '@mike-eka/shared/sheet.js';
import { layOutLyric, showCount, showNext } from '@mike-eka/shared/stage.js';
import { upNext } from '@mike-eka/shared/upnext.js';
import { audio, goHome, s, song, type Line, type Song } from '@/lib/party';
import { BackButton } from './bits';

// The lyrics follow the music on every frame and are placed by measuring, so
// they're drawn straight into the page. React only makes the empty frame.
const $ = (id: string) => document.getElementById(id)!;
let drawn: string | null = null; // which line is on screen, so it's only laid out once

export function Stage() {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    drawn = null;
    drawLyrics();
  });
  useEffect(() => {
    const again = () => { drawn = null; };
    const size = new ResizeObserver(again);
    size.observe(box.current!);
    document.fonts.addEventListener('loadingdone', again);
    return () => {
      size.disconnect();
      document.fonts.removeEventListener('loadingdone', again);
    };
  }, []);
  return (
    <section id="stage" aria-label="Lyrics" ref={box}>
      <BackButton onClick={goHome}>Back to songs</BackButton>
      <div className="frame">
        <p className="section" id="section" />
        <p className="part-next" id="part-next" hidden />
        <div className="now" id="now" />
        <p className="upcoming" id="upcoming" />
        <div className="dots" id="dots" aria-hidden="true"><i /><i /><i /></div>
        <div className="stage-note" role="alert">{s.note}</div>
      </div>
    </section>
  );
}

export function drawLyrics() {
  if (!s.cur || !document.getElementById('now')) return;
  const x = song(s.cur.song);
  const t = audio.currentTime;
  const length = audio.duration || 0;
  const i = activeLine(x.lines, t);
  const cue = upNext(x.lines, t);
  const key = `${i}:${!!cue?.big}`;
  if (drawn !== key) {
    drawn = key;
    layOutLine(x, i, cue);
  }
  const line = x.lines[i];
  const wipe = $('now').querySelector<HTMLElement>('.wipe');
  if (wipe && !cue?.big) {
    const end = x.lines[i + 1] ? x.lines[i + 1].t : length || line.t + 10;
    wipe.style.setProperty('--p', `${Math.min(100, ((t - line.t) / singingTime(line, end)) * 100).toFixed(1)}%`);
  }
  // After a break, three dots count the singer back in.
  showCount($('part-next'), $('dots'), cue);

  const bar = document.getElementById('bar');
  if (!bar) return;
  const pct = length ? (t / length) * 100 : 0;
  bar.style.width = `${pct.toFixed(2)}%`;
  bar.parentElement!.setAttribute('aria-valuenow', String(Math.round(pct)));
}

const make = (tag: string, cls: string, ...kids: (Node | string)[]) => {
  const node = document.createElement(tag);
  node.className = cls;
  node.append(...kids);
  return node;
};

function layOutLine(x: Song, i: number, cue: ReturnType<typeof upNext>) {
  const line: Line | undefined = x.lines[i];
  const now = $('now');
  now.className = 'now';
  now.style.fontSize = '';
  let section = '';
  for (let j = i; j >= 0 && !section; j--) section = x.lines[j].section;
  $('section').textContent = section;
  showNext({ now, upcoming: $('upcoming'), pill: $('part-next') }, cue, line, s.chords);
  if (cue?.big) return;
  if (!line) now.replaceChildren(make('div', 'title-card', make('b', '', x.title), make('small', '', credit(x as Required<Song>))));
  else if (!line.lyric) {
    now.replaceChildren(make('div', 'break', ...(line.chords && s.chords ? line.chords.trim().split(/\s+/).map((c) => make('span', '', c)) : ['♪'])));
  } else layOutLyric(now, line, s.chords);
}
