'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { activeLine, credit, singingTime } from '@mike-eka/shared/sheet.js';
import { layOutLyric, showNext } from '@mike-eka/shared/stage.js';
import { upNext } from '@mike-eka/shared/upnext.js';
import { PACES, audio, draw, fixUrl, goHome, s, save, song, type Line, type SheetLine, type Song } from '@/lib/party';
import { BackButton, Icon } from './bits';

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
  const x = song(s.cur!.song);
  return (
    <section id="stage" aria-label="Lyrics" ref={box}>
      <BackButton onClick={goHome}>Back to songs</BackButton>
      {x.needs ? <Page key={s.cur!.n} x={x} /> : (
      <div className="frame">
        <p className="section" id="section" />
        <p className="part-next" id="part-next" hidden>Up next</p>
        <div className="now" id="now" />
        <p className="upcoming" id="upcoming" />
        <div className="stage-note" role="alert">{s.note}</div>
      </div>
      )}
    </section>
  );
}

// Words that aren't all timed can't follow the music, so they're all here to scroll.
function Page({ x }: { x: Song }) {
  const page = useRef<HTMLDivElement>(null);
  const lines = x.sheet!;
  useEffect(() => () => { s.scrolling = false; }, []); // the next song starts still
  useLayoutEffect(() => {
    const lay = () => page.current?.querySelectorAll<HTMLElement>('.now').forEach((el) => layOutLyric(el, lines[Number(el.dataset.line)], s.chords));
    lay();
    const size = new ResizeObserver(lay);
    size.observe(page.current!);
    document.fonts.addEventListener('loadingdone', lay);
    return () => {
      size.disconnect();
      document.fonts.removeEventListener('loadingdone', lay);
    };
  }, [lines, s.chords]);
  return (
    <div className="page" tabIndex={0} role="region" aria-label="All the words">
      <div ref={page}>
        <h2>{x.title}</h2>
        <p>{credit(x as Required<Song>)}</p>
        <p role="alert">{s.note}</p>
        {lines.map((l, i) => <PageLine key={i} l={l} i={i} />)}
        <p className="help">
          {x.needs === 'words' ? 'Nobody has added the words yet. ' : 'These words aren’t timed to the music yet. '}
          <a href={fixUrl(x.id)}>{x.needs === 'words' ? 'Add them' : 'Help time them'}</a>
        </p>
      </div>
    </div>
  );
}

const PageLine = ({ l, i }: { l: SheetLine; i: number }) => (
  <>
    {l.section && <h3>{l.section}</h3>}
    {l.lyric ? <div className="now" data-line={i} /> : l.chords && s.chords && <p className="only-chords">{l.chords.trim()}</p>}
  </>
);

// On a phone the whole page scrolls. On a bigger screen, only the words do.
function scroller() {
  const page = document.querySelector<HTMLElement>('.page');
  if (!page) return null;
  const own = getComputedStyle(page).overflowY === 'auto';
  const dock = document.getElementById('dock')!;
  return {
    el: own ? page : document.scrollingElement!,
    left: own ? page.scrollHeight - page.clientHeight - page.scrollTop : page.getBoundingClientRect().bottom - dock.getBoundingClientRect().top,
    line: parseFloat(getComputedStyle(page.querySelector('.now') || page).fontSize),
  };
}

export const toTop = () => scroller()?.el.scrollTo(0, 0);

let at = 0; // where it has got to: scrollTop drops the fractions
let last = 0;
let touching = false;

function autoScroll() {
  const now = performance.now();
  const gone = Math.min(now - last, 100) / 1000;
  last = now;
  const to = s.scrolling && !touching && scroller();
  if (!to) return;
  if (to.left <= 1) {
    s.scrolling = false;
    draw();
    return;
  }
  if (Math.abs(to.el.scrollTop - at) > 2) at = to.el.scrollTop; // someone scrolled by hand
  at += s.pace * 0.145 * to.line * gone; // in letter heights, so a phone and a TV keep the same pace
  to.el.scrollTop = at;
}

export function AutoScroll() {
  useEffect(() => {
    const touch = (e: TouchEvent) => { touching = e.touches.length > 0; };
    const kinds = ['touchstart', 'touchend', 'touchcancel'] as const;
    kinds.forEach((k) => addEventListener(k, touch, { passive: true }));
    return () => {
      touching = false;
      kinds.forEach((k) => removeEventListener(k, touch));
    };
  }, []);
  const toggle = () => {
    s.scrolling = !s.scrolling;
    if (s.scrolling && scroller()!.left <= 1) toTop();
    draw();
  };
  const pace = (by: number) => { s.pace = Math.min(PACES, Math.max(1, s.pace + by)); save(); draw(); };
  return (
    <div className="auto-scroll" role="group" aria-label="Auto-scroll">
      <button className="btn pink" type="button" aria-pressed={s.scrolling} onClick={toggle}><Icon size={20} box={32} path={s.scrolling ? 'M8 6H13V26H8ZM19 6H24V26H19Z' : 'M9 5L27 16L9 27Z'} />Auto-scroll</button>
      <button className="btn quiet" type="button" aria-label="Scroll slower" disabled={s.pace <= 1} onClick={() => pace(-1)}><Icon size={24} box={24} path="M5 12H19" /></button>
      <span aria-live="polite"><b>{s.pace}</b><small>speed</small></span>
      <button className="btn quiet" type="button" aria-label="Scroll faster" disabled={s.pace >= PACES} onClick={() => pace(1)}><Icon size={24} box={24} path="M5 12H19M12 5V19" /></button>
    </div>
  );
}

export function drawLyrics() {
  if (!s.cur) return;
  drawProgress();
  autoScroll();
  if (!document.getElementById('now')) return;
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
}

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function drawProgress() {
  const t = audio.currentTime;
  const length = audio.duration || 0;
  const bar = document.getElementById('bar');
  if (!bar) return;
  bar.style.setProperty('--at', String(length ? t / length : 0));
  const slider = $('seek') as HTMLInputElement;
  slider.disabled = !length;
  slider.max = String(length);
  slider.value = String(t);
  const said = `${clock(t)} / ${clock(length)}`;
  if ($('time').textContent === said) return;
  $('time').textContent = said;
  slider.setAttribute('aria-valuetext', `${clock(t)} of ${clock(length)}`);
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
  showNext({ now, upcoming: $('upcoming'), label: $('part-next'), section: $('section') }, cue, line, s.chords);
  if (cue?.big) return;
  if (!line) now.replaceChildren(make('div', 'title-card', make('b', '', x.title), make('small', '', credit(x as Required<Song>))));
  else if (!line.lyric) {
    now.replaceChildren(make('div', 'break', ...(line.chords && s.chords ? line.chords.trim().split(/\s+/).map((c) => make('span', '', c)) : ['♪'])));
  } else layOutLyric(now, line, s.chords);
}
