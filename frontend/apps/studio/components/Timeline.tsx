'use client';

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { openAdd } from '@/lib/adding';
import { changeFill, converting, fillLine, select, setTapping, setTime } from '@/lib/editor';
import { FILLS } from '@mike-eka/shared/sheet.js';
import { EDGE, PEAKS, audio, inner, loadTrack, seek, setRate, timeAt, togglePlay, xOf } from '@/lib/player';
import { clamp, draw, drawNow, focusTable, s } from '@/lib/state';
import { formatTime } from '@/lib/words.js';
import { Glyph, press } from './bits';
import { drawStage } from './Details';

const TRACKS = [['karaoke', 'Instrumental', 'Without the singer'], ['original', 'Original', 'With the singer. Easier to time to.']] as const;
const tl = () => document.getElementById('timeline')!;

// Zooms around the playhead, or around a point such as the mouse.
export function zoomTo(zoom: number, clientX?: number) {
  if (!audio.duration) return;
  const edge = tl().getBoundingClientRect();
  const x = clientX ?? clamp(xOf(audio.currentTime) + document.getElementById('space')!.getBoundingClientRect().left, edge.left, edge.right);
  const t = timeAt(x);
  s.zoom = clamp(zoom, 1, Math.max(1, audio.duration / 5));
  drawNow();
  tl().scrollLeft = xOf(t) - (x - edge.left);
  drawWave();
}

export function Timeline() {
  const box = useRef<HTMLDivElement>(null);
  const on = !!s.open;
  const missing = on && !s.open!.track;
  const job = missing ? converting(s.open!.id) : undefined;

  useEffect(() => {
    const el = box.current!;
    const size = new ResizeObserver(() => { s.width = el.clientWidth; draw(); });
    size.observe(el);
    // React can't stop the page itself zooming, so this one is added by hand.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(s.zoom * Math.exp(-e.deltaY / 200), e.clientX);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    let frame = requestAnimationFrame(function tick() {
      if (audio && !audio.paused) { drawStage(); drawWave(); }
      frame = requestAnimationFrame(tick);
    });
    return () => {
      size.disconnect();
      el.removeEventListener('wheel', wheel);
      cancelAnimationFrame(frame);
    };
  }, []);
  useLayoutEffect(() => { drawWave(); });

  const onKeyDown = (e: KeyboardEvent) => {
    const by = ({ ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -10, PageUp: 10 } as Record<string, number>)[e.key];
    if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    e.nativeEvent.stopPropagation();
    seek(audio.currentTime + by * (e.shiftKey ? 5 : 1));
  };

  return (
    <section className="deck" id="deck" aria-label="Timeline" inert={!on}>
      <div className="transport">
        <button className="b icon-b" type="button" title="Back to the start (Home)" aria-label="Back to the start" onClick={press(() => seek(0))}><Glyph box="0 0 16 16" path="M3 3V13M13 3L6 8L13 13Z" /></button>
        <button className={s.playing ? 'b icon-b on' : 'b icon-b'} id="play" type="button" title="Play (Space)" aria-label={s.playing ? 'Pause' : 'Play'} onClick={press(togglePlay)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path className="i-play" d="M4 2.5L13 8L4 13.5Z" /><path className="i-pause" d="M4 3H6.5V13H4ZM9.5 3H12V13H9.5Z" /></svg>
        </button>
        <span className="clock"><b id="clock" /> / <span id="length">{formatTime(Math.round(s.duration * 10) / 10)}</span></span>
        <button className="b" type="button" aria-pressed={s.tapping} title="Tap to time (T)" onClick={press(() => setTapping(!s.tapping))}>Tap to time <kbd>T</kbd></button>
        <fieldset className="either"><legend className="sr">Which track to hear</legend>
          {TRACKS.map(([value, text, title]) => (
            <label key={value} title={title}><input type="radio" name="which" value={value} checked={s.which === value} disabled={value === 'original' && !s.open?.original} onChange={() => { s.which = value; loadTrack(); draw(); }} /><span>{text}</span></label>
          ))}
        </fieldset>
        <label className="inline" title="How fast the track plays while you work">Play speed<select value={s.rate} onChange={(e) => setRate(Number(e.target.value))}><option value={0.5}>0.5×</option><option value={0.75}>0.75×</option><option value={1}>1×</option></select></label>
        <FillSpeed />
        <span className="grow" />
        <button className="b icon-b" id="zoom-out" type="button" title="Zoom out (−)" aria-label="Zoom out" onClick={press(() => zoomTo(s.zoom / 1.6))}><Glyph box="0 0 16 16" path="M3 8H13" line /></button>
        <button className="b icon-b" id="zoom-in" type="button" title="Zoom in (+)" aria-label="Zoom in" onClick={press(() => zoomTo(s.zoom * 1.6))}><Glyph box="0 0 16 16" path="M3 8H13M8 3V13" line /></button>
        <button className="b" id="zoom-fit" type="button" title="See the whole song (0)" onClick={press(() => zoomTo(1))}>Fit</button>
      </div>
      <div className="timeline" id="timeline" ref={box} onScroll={drawWave}>
        <div className="space" id="space" style={{ width: s.width ? s.width * s.zoom : undefined }}>
          <canvas id="wave" tabIndex={0} role="slider" aria-label="Playhead" aria-valuemin={0} aria-valuenow={0} onKeyDown={onKeyDown}
            onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); seek(timeAt(e.clientX)); }}
            onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(timeAt(e.clientX)); }} />
          <div id="marks">{s.duration > 0 && s.lines.map((line, i) => line.t !== null && <Mark key={i} i={i} t={line.t} />)}</div>
        </div>
      </div>
      {missing && (
        <div className={job && job.state !== 'failed' ? 'missing calm' : 'missing'} role="status">
          <span>{job?.state === 'failed' ? 'Making the track didn’t work. Try again from the song list. Your words are safe.'
            : job ? 'The track is being made. You can check the words while you wait.'
              : 'This song has no track yet.'}</span>
          {!job && <button className="b" type="button" onClick={() => openAdd(s.open!.id)}>Add its track</button>}
        </div>
      )}
    </section>
  );
}

function FillSpeed() {
  const i = fillLine();
  const line = s.lines[i];
  const fill = line?.fill || 1;
  return (
    <div className="fill" role="group" aria-label="Fill speed" title="How fast the highlight fills this line">
      <button className="b icon-b" type="button" title="Fill slower ([)" aria-label="Fill slower" disabled={!line || fill <= FILLS[0]} onClick={press(() => changeFill(-1))}><Glyph box="0 0 16 16" path="M3 8H13" line /></button>
      <span aria-live="polite"><b>{fill}×</b><small>{line ? `fill, line ${i + 1}` : 'fill'}</small></span>
      <button className="b icon-b" type="button" title="Fill faster (])" aria-label="Fill faster" disabled={!line || fill >= FILLS.at(-1)!} onClick={press(() => changeFill(1))}><Glyph box="0 0 16 16" path="M3 8H13M8 3V13" line /></button>
    </div>
  );
}

function Mark({ i, t }: { i: number; t: number }) {
  const drag = useRef<{ x: number; off: number; moved: boolean } | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, off: e.clientX - e.currentTarget.getBoundingClientRect().left - 7, moved: false };
    select(i);
    focusTable();
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || (!d.moved && Math.abs(e.clientX - d.x) < 3)) return;
    setTime(i, timeAt(e.clientX - d.off), { undoable: !d.moved });
    d.moved = true;
  };
  const up = () => {
    if (drag.current && !drag.current.moved) seek(t);
    drag.current = null;
  };
  return (
    <div className={i === s.sel ? 'mark sel' : 'mark'} style={{ left: xOf(t) }} title={`Line ${i + 1}, ${formatTime(t)}. Drag to move.`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}><span>{i + 1}</span></div>
  );
}

function drawWave() {
  if (!audio) return;
  const box = tl();
  const w = box.clientWidth;
  const cv = document.getElementById('wave') as HTMLCanvasElement;
  const h = 112;
  const t = audio.currentTime;
  const length = audio.duration || 0;
  const clock = formatTime(Math.round(t * 10) / 10);
  document.getElementById('clock')!.textContent = clock;
  cv.setAttribute('aria-valuemax', String(Math.round(length)));
  cv.setAttribute('aria-valuenow', String(Math.round(t)));
  cv.setAttribute('aria-valuetext', clock);
  if (!w || !s.width) return;
  const dpr = devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = h * dpr;
    cv.style.width = `${w}px`;
  }
  const g = cv.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  if (!length || !s.open) return;
  // Follow the playhead when zoomed in.
  const at = xOf(t);
  if (!audio.paused && s.zoom > 1 && (at < box.scrollLeft || at > box.scrollLeft + w * 0.9)) box.scrollLeft = at - w * 0.1;
  const left = box.scrollLeft;
  const per = length / inner(); // seconds in a pixel

  const tick = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((n) => n / per > 60) || 300;
  g.font = '500 11px "Baloo 2"';
  for (let k = Math.max(0, Math.floor(((left - EDGE) * per) / tick)); k * tick <= length; k++) {
    const x = xOf(k * tick) - left;
    if (x > w) break;
    g.fillStyle = '#4A2A60';
    g.fillRect(x, 0, 1, h);
    g.fillStyle = '#CDB8D8';
    if (x < w - 34) g.fillText(tick < 1 ? formatTime(k * tick) : `${Math.floor((k * tick) / 60)}:${String((k * tick) % 60).padStart(2, '0')}`, x + 4, 12);
  }

  const mid = 18 + (h - 18) / 2;
  if (s.peaks) {
    for (let x = 0; x < w; x += 2) {
      const from = Math.max(0, Math.floor((x + left - EDGE) * per * PEAKS));
      const to = Math.max(from + 1, Math.ceil((x + 2 + left - EDGE) * per * PEAKS));
      if (x + left < EDGE || from >= s.peaks.length) continue;
      let top = 0;
      for (let j = from; j < to && j < s.peaks.length; j++) top = Math.max(top, s.peaks[j]);
      g.fillStyle = x + left < at ? '#FF3D7F' : '#8A52BC';
      g.fillRect(x, mid - top * 42, 1.4, Math.max(1, top * 84));
    }
  }
  g.fillStyle = '#FFC22E';
  g.fillRect(at - left - 1, 0, 2, h);
  g.beginPath();
  g.moveTo(at - left - 6, 0);
  g.lineTo(at - left + 6, 0);
  g.lineTo(at - left, 8);
  g.fill();
}
