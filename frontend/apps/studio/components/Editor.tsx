'use client';

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import pink from '@mike-eka/shared/assets/head-pink.svg';
import { openPaste } from '@/lib/adding';
import { fillAll, downloadSheet, after, chordsChecked, enterCell, fold, focusCell, insert, isFolded, removeLine, select, setTapping, setTime, shift, shiftLine, startSection, tap, typeIn, wordsOf } from '@/lib/editor';
import { PLAYED, SUNG, firstPlace, moveLine, sectionAt, sectionsOf } from '@/lib/sections.js';
import { PUBLIC, dropDraft, hasDraft } from '@/lib/published';
import { dismiss, reopen } from '@/lib/library';
import { autoTime, repeat, timingJob } from '@/lib/timing';
import { clamp, draw, focusTable, s, some, toast, type Line } from '@/lib/state';
import { formatTime, outOfOrder, readTime, stats, toCheck } from '@/lib/words.js';
import { Glyph, press } from './bits';
import { doing } from './Library';

type Section = { name: string; from: number; to: number };

export function Editor() {
  const on = !!s.open;
  const { words, timed } = stats(s.lines);
  const look = s.lines.filter(toCheck).length;
  const named = s.lines.some((l) => l.section.trim());
  const line = s.lines[s.sel];
  const finding = timingJob();
  const wordy = s.lines.some((l) => l.lyric.trim());

  return (
    <main className="panel editor" aria-label="Words and timing">
      <div className="panel-top" id="editor-top" hidden={!on}>
        <button className="b main" id="paste" type="button" onClick={openPaste}>Paste words</button>
        <button className="b" type="button" title="Add a line below (Enter in the last row)" onClick={() => insert(after())}>Add line</button>
        <Menu name="Add section">
          <small>{line ? `Starts at line ${s.sel + 1}` : 'On a new line'}</small>
          {SUNG.map((x) => <button className="b" type="button" key={x} onClick={() => startSection(x)}>{x}</button>)}
          <small>On a line of its own</small>
          {PLAYED.map((x) => <button className="b" type="button" key={x} title={x === 'Intro' ? 'Goes at the top' : undefined} onClick={() => startSection(x)}>{x}</button>)}
        </Menu>
        <button className="b" type="button" onClick={() => insert(after(), { section: 'Break' })}>Add break</button>
        {!PUBLIC && <button className="b" id="auto-time" type="button" disabled={!wordy || !s.open?.voice || !!finding || s.tapping} onClick={press(autoTime)}
          title={on && !s.open!.voice ? 'This needs a recording of the singer alone, which this song doesn’t have' : wordy ? 'Find when each line is sung' : 'Add some words first'}>Auto time</button>}
        <button className="b" id="fold" type="button" aria-pressed={isFolded()} disabled={!named} title="See only the sections, to put them in order" onClick={press(() => fold(!isFolded()))}>Sections only</button>
        <Menu name="More">
          <button className="b" type="button" title="Give every line the fill speed of this one" disabled={!line} onClick={fillAll}>Use this fill speed for every line</button>
          <button className="b" type="button" title="Download the lyrics and times as a text file" onClick={downloadSheet}>Download the song sheet</button>
          {PUBLIC && <button className="b" type="button" title="Forget your changes in this browser" disabled={!on || !(s.dirty || hasDraft(s.open!.id))}
            onClick={() => { s.replacing = { text: 'This forgets your changes to this song in this browser. You can’t undo it.', use: () => { dropDraft(s.open!.id); reopen(); } }; draw(); }}>Go back to the published words</button>}
        </Menu>
        <span className="grow" />
        <span id="timed" className={words > 0 && timed === words && !look ? 'all' : ''}>{[look && `${look} to check`, words && `${timed} of ${words} timed`].filter(Boolean).join(', ')}</span>
      </div>
      {s.tapping && (
        <div className="tapbar">
          <b>Tap to time</b>
          <span>{line && `${s.sel + 1}. ${wordsOf(line)}`}</span>
          <button className="b hot" type="button" onClick={press(tap)}>Starts now <kbd>Enter</kbd></button>
          <button className="b" type="button" onClick={press(() => setTapping(false))}>Done <kbd>Esc</kbd></button>
        </div>
      )}
      {finding && (
        <div className="tapbar" role="status">
          <b>Auto timing</b>
          <span>{doing(finding)}</span>
          <button className="b" type="button" onClick={press(() => dismiss(finding))}>Cancel</button>
        </div>
      )}
      {on ? <Table /> : s.shown && (
        <div className="empty"><img src={pink.src} alt="" width="56" height="56" /><p>{s.songs.length ? `Choose a song, or ${PUBLIC ? 'request' : 'add'} one.` : PUBLIC ? 'No songs yet.' : 'Add your first song.'}</p></div>
      )}
      <p className="sr" id="chosen" aria-live="polite">{s.chosen}</p>
      <p className="sr" aria-live="assertive">{s.moved}</p>
    </main>
  );
}

// Closes once something in it is chosen, or on a press elsewhere.
function Menu({ name, children }: { name: string; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const away = (e: Event) => { if (!box.current!.contains(e.target as Node)) box.current!.open = false; };
    addEventListener('pointerdown', away);
    return () => removeEventListener('pointerdown', away);
  }, []);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !box.current!.open) return;
    e.nativeEvent.stopPropagation();
    box.current!.open = false;
    box.current!.querySelector('summary')!.focus();
  };
  return (
    <details className="more" ref={box} onKeyDown={onKeyDown}>
      <summary className="b">{name}<Glyph box="0 0 12 12" path="M2.5 4.5L6 8L9.5 4.5" /></summary>
      <div onClick={(e) => { if ((e.target as HTMLElement).closest('button')) box.current!.open = false; }}>{children}</div>
    </details>
  );
}

function Table() {
  const box = useRef<HTMLDivElement>(null);
  const folded = isFolded();
  const sections: Section[] = sectionsOf(s.lines);
  const named = sections.some((x) => x.name);

  // The sticky heading would cover a row scrolled to the very top.
  useLayoutEffect(() => {
    const row = box.current!.querySelector<HTMLElement>(folded ? '.head.sel' : 'tr.sel:not(.head)');
    if (!row) return;
    const { scrollTop, clientHeight } = box.current!;
    if (row.offsetTop - 34 < scrollTop) box.current!.scrollTop = row.offsetTop - 34;
    else if (row.offsetTop + 72 > scrollTop + clientHeight) box.current!.scrollTop = row.offsetTop + 72 - clientHeight;
  }, [s.reveal, folded]);

  const onKeyDown = (e: KeyboardEvent) => {
    const at = e.target as HTMLElement;
    const key = at.dataset.col;
    if (!key || e.nativeEvent.isComposing || e.altKey) return;
    const i = s.sel;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      focusCell(i + (e.key === 'ArrowUp' ? -1 : 1), key);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (key === 't') at.blur();
      if (i + 1 < s.lines.length) focusCell(i + 1, key);
      else insert(i + 1);
    } else if (e.key === 'Escape') {
      e.nativeEvent.stopPropagation();
      box.current!.focus();
    }
  };
  const onClick = (e: MouseEvent) => {
    const at = e.target as HTMLElement;
    const row = at.closest('tr');
    if (!row || row.matches('.head') || (at.closest('input, button') && !s.tapping)) return;
    select(Number(row.dataset.line));
    focusTable();
  };

  return (
    <div className={s.tapping ? 'scroll tapping' : 'scroll'} id="table" ref={box} tabIndex={0} role="region" aria-label="Lines" aria-describedby="chosen">
      <table>
        <thead><tr><th scope="col">#</th><th scope="col">Time</th><th scope="col">Section</th><th scope="col">Chords</th><th scope="col">Words</th><th scope="col"><span className="sr">Remove</span></th></tr></thead>
        <tbody id="rows" className={folded ? 'folded' : ''} onKeyDown={onKeyDown} onClick={onClick}>
          {sections.map((x, k) => (
            <Fragment key={k}>
              {named && <Heading sections={sections} k={k} />}
              {s.lines.slice(x.from, x.to).map((line, j) => <LineRow key={`line-${x.from + j}`} line={line} i={x.from + j} box={box} lift={s.drag?.i === x.from + j} />)}
            </Fragment>
          ))}
        </tbody>
      </table>
      {s.drag && !s.drag.still && <div className="land" style={{ top: s.drag.y }} />}
      {!s.lines.length && <p className="blank">No words yet. Paste them, or add a line.</p>}
    </div>
  );
}

function LineRow({ line, i, box, lift }: { line: Line; i: number; box: Box; lift: boolean }) {
  const n = i + 1;
  const late = outOfOrder(s.lines, i);
  const cls = [line.t !== null && 'timed', late && 'late', i === s.sel && 'sel', lift && 'lift'].filter(Boolean).join(' ');
  const cell = (key: 'section' | 'chords' | 'lyric', look: string, label: string, title?: string) => (
    <td><input className={look} value={line[key]} title={title} aria-label={`${label}, line ${n}`} autoComplete="off" spellCheck={false} data-k={`${key}-${i}`} data-col={key}
      readOnly={s.tapping} onFocus={() => enterCell(i)} onChange={(e) => typeIn(i, key, e.target.value)} /></td>
  );
  return (
    <tr className={cls} data-line={i}>
      <td>{toCheck(line) && <button type="button" className="look" title="Not sure about these chords. Press when you’ve checked them." aria-label={`Chords checked, line ${n}`} data-k={`look-${i}`} onClick={() => chordsChecked(i)}>?</button>}
        <button type="button" className="line-grip" tabIndex={-1} data-k={`line-${i}`} disabled={s.tapping} title={s.tapping ? undefined : 'Drag to move this line (⌥⇧↑ ⌥⇧↓)'} aria-label={`Line ${n}`}
          onClick={() => { if (moved) moved = false; else { select(i); focusTable(); } }} {...lineGrip(box, i)}><Dots />{n}</button></td>
      <td><TimeBox line={line} i={i} title={late ? 'Starts before the line above' : line.t === null ? 'Not timed yet' : ''} /></td>
      {cell('section', 's', 'Section')}
      {cell('chords', 'c', 'Chords', 'Spaces slide a chord along. The preview shows where it lands.')}
      {cell('lyric', 'w', 'Words')}
      <td><button type="button" className="del" title="Remove line" aria-label={`Remove line ${n}`} data-k={`x-${i}`} onClick={() => removeLine(i)}><Glyph box="0 0 12 12" path="M2 2L10 10M10 2L2 10" /></button></td>
    </tr>
  );
}

// What's typed only counts once the box is left.
function TimeBox({ line, i, title }: { line: Line; i: number; title: string }) {
  const [typed, setTyped] = useState<string | null>(null);
  const done = () => {
    if (typed === null) return;
    setTyped(null);
    const t = readTime(typed);
    if (t === undefined) toast('Type a time like 1:05.5, or clear it.');
    else if (t !== line.t && typed !== formatTime(line.t)) setTime(i, t);
  };
  return (
    <input className="t" value={typed ?? formatTime(line.t)} title={title} aria-label={`Time, line ${i + 1}`} autoComplete="off" spellCheck={false} data-k={`t-${i}`} data-col="t"
      readOnly={s.tapping} onFocus={(e) => { enterCell(i); e.target.select(); }} onChange={(e) => setTyped(e.target.value)} onBlur={done} />
  );
}

// ---------------------------------------------------------------- dragging

// A line is dragged by its grip, and a bar shows where it will land.
let held: { by: HTMLElement; id: number; // `by` is what was pressed: a drag passes over other grips
  x: number; from: number; y: number; on: boolean; frame: number; stop: () => void } | null = null;
let moved = false; // a drag ends in a click as well

type Box = { current: HTMLDivElement | null };
type Landing = { y: number; drop: (() => void) | null }; // no `drop` if it would stay where it is

const nearest = <T extends { y: number }>(gaps: T[], y: number) => gaps.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));

// What a grip needs to be dragged. `land` says where it would go from a height in the table.
function gripOf(box: Box, i: number, land: (el: HTMLElement, y: number) => Landing) {
  const follow = () => {
    if (!held) return;
    const el = box.current!;
    const edge = el.getBoundingClientRect();
    const near = 40;
    const by = held.y < edge.top + 30 + near ? held.y - (edge.top + 30 + near) : held.y > edge.bottom - near ? held.y - (edge.bottom - near) : 0;
    if (by) el.scrollTop += clamp(by / 3, -16, 16);
    const { y, drop } = land(el, held.y - edge.top + el.scrollTop);
    if (!s.drag || s.drag.y !== y || s.drag.still !== !drop) { s.drag = { i, y, still: !drop }; draw(); }
    held.frame = requestAnimationFrame(follow);
  };
  const letGo = (grip: HTMLElement, dropped: boolean) => {
    if (held?.by !== grip) return;
    const { on, id, y, frame, stop } = held;
    held = null;
    stop();
    if (!on) return;
    cancelAnimationFrame(frame);
    s.drag = null;
    getSelection()?.removeAllRanges(); // a box may have started selecting
    // Where it is now, not at the last frame: a quick flick can end between two.
    const el = box.current!;
    const { drop } = land(el, y - el.getBoundingClientRect().top + el.scrollTop);
    if (!dropped) s.moved = 'Not moved.';
    draw();
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    if (dropped && drop) { grip.blur(); drop(); }
  };
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      moved = false;
      if (e.button || !e.isPrimary || s.tapping) return;
      const grip = e.currentTarget;
      const keys = (x: globalThis.KeyboardEvent) => {
        if (!held?.on) return;
        x.preventDefault();
        x.stopImmediatePropagation();
        if (x.key === 'Escape') letGo(grip, false);
      };
      addEventListener('keydown', keys, true);
      held = { by: grip, id: e.pointerId, x: e.clientX, from: e.clientY, y: e.clientY, on: false, frame: 0, stop: () => removeEventListener('keydown', keys, true) };
      grip.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (held?.by !== e.currentTarget) return;
      held.y = e.clientY;
      if (held.on || Math.hypot(e.clientX - held.x, e.clientY - held.from) < 5) return;
      held.on = true;
      moved = true;
      follow();
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => { if (held?.by === e.currentTarget) held.y = e.clientY; letGo(e.currentTarget, true); },
    onPointerCancel: (e: PointerEvent<HTMLElement>) => letGo(e.currentTarget, false),
    onLostPointerCapture: (e: PointerEvent<HTMLElement>) => letGo(e.currentTarget, false),
  };
}

// Between two lines. The end of one section and the start of the next are two
// places, above and below the heading.
const lineGrip = (box: Box, i: number) => gripOf(box, i, (el, y) => {
  const rows = [...el.querySelectorAll<HTMLElement>('tr[data-line]')];
  const gap = nearest((sectionsOf(s.lines) as Section[]).flatMap(({ from, to }, k) => [
    { y: rows[from].offsetTop, k, at: 0 },
    ...rows.slice(from, to).map((row, n) => ({ y: row.offsetTop + row.offsetHeight, k, at: n + 1 - (i >= from && i <= from + n ? 1 : 0) })),
  ]), y);
  return { y: gap.y, drop: moveLine(s.lines, i, gap.k, gap.at) ? () => shiftLine(i, gap.k, gap.at) : null };
});

const Dots = () => <i><Glyph box="0 0 12 16" path="M4 3.5V3.5M8 3.5V3.5M4 8V8M8 8V8M4 12.5V12.5M8 12.5V12.5" /></i>;

// ---------------------------------------------------------------- sections

function Heading({ sections, k }: { sections: Section[]; k: number }) {
  const { name, from, to } = sections[k];
  const least = firstPlace(sections);
  const places = sections.length - least;
  const untimed = s.lines.slice(from, to).filter((l) => l.t === null).length;
  const count = `${some(to - from, 'line', 'lines')}${untimed ? `, ${untimed === to - from ? 'not timed' : `${untimed} not timed`}` : ''}`;
  const what = <><b>{name || 'No section name'}</b><small>{count}</small></>;

  const step = (way: 'up' | 'down', by: number) => (
    <button type="button" className="step" data-k={`${way}-${k}`} disabled={s.tapping} title={`Move ${way} (⌥${by < 0 ? '↑' : '↓'})`} aria-label={`Move ${name} ${way}`}
      aria-disabled={k + by < least || k + by >= sections.length ? true : undefined} onClick={() => shift(k, k + by)}>
      <Glyph box="0 0 12 12" path={way === 'up' ? 'M6 10V2M2.5 5.5L6 2L9.5 5.5' : 'M6 2V10M2.5 6.5L6 10L9.5 6.5'} />
    </button>
  );

  return (
    <tr className={['head', sectionAt(sections, s.sel) === k && 'sel'].filter(Boolean).join(' ')} data-section={k}>
      <td colSpan={5}>
        <div>
          {name ? (
            <button type="button" className="name" data-k={`name-${k}`} disabled={s.tapping} aria-label={`${name}, ${count}, section ${k - least + 1} of ${places}`} onClick={() => select(from)}>{what}</button>
          ) : <span className="name" title="These lines stay first. Give them a section name to move them.">{what}</span>}
          {name && <button type="button" className="step again" data-k={`again-${k}`} disabled={s.tapping} title="Sung twice in a row? Put this section in again" aria-label={`Repeat ${name}`} onClick={() => repeat(k)}>Repeat</button>}
          {name && step('up', -1)}{name && step('down', 1)}
        </div>
      </td>
      <td />
    </tr>
  );
}
