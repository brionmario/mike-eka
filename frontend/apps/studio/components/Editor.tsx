'use client';

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import pink from '@mike-eka/shared/assets/head-pink.svg';
import { exportSubs, importSubs, openPaste } from '@/lib/adding';
import { fillAll, downloadSheet, after, chordsChecked, enterCell, fold, focusCell, insert, isFolded, removeLine, select, setTapping, setTime, shift, singable, tap, typeIn, wordsOf } from '@/lib/editor';
import { firstPlace, sectionAt, sectionsOf } from '@/lib/sections.js';
import { PUBLIC, dropDraft, hasDraft } from '@/lib/published';
import { reopen } from '@/lib/library';
import { clamp, draw, focusTable, s, some, toast, type Line } from '@/lib/state';
import { formatTime, outOfOrder, readTime, stats, toCheck } from '@/lib/words.js';
import { Glyph, press } from './bits';

type Section = { name: string; from: number; to: number };

export function Editor() {
  const more = useRef<HTMLDetailsElement>(null);
  const on = !!s.open;
  const { words, timed } = stats(s.lines);
  const look = s.lines.filter(toCheck).length;
  const named = s.lines.some((l) => l.section.trim());
  const line = s.lines[s.sel];

  useEffect(() => {
    const away = (e: Event) => { if (!more.current!.contains(e.target as Node)) more.current!.open = false; };
    addEventListener('pointerdown', away);
    return () => removeEventListener('pointerdown', away);
  }, []);

  return (
    <main className="panel editor" aria-label="Words and timing">
      <div className="panel-top" id="editor-top" hidden={!on}>
        <button className="b main" id="paste" type="button" onClick={openPaste}>Paste words</button>
        <button className="b" type="button" title="Add a line below (Enter in the last row)" onClick={() => insert(after())}>Add line</button>
        <button className="b" type="button" onClick={() => insert(after(), { section: 'Break' })}>Add break</button>
        <button className="b" id="fold" type="button" aria-pressed={isFolded()} disabled={!named} title="See only the sections, to put them in order" onClick={press(() => fold(!isFolded()))}>Sections only</button>
        <details className="more" ref={more}>
          <summary className="b">More</summary>
          <div onClick={() => { more.current!.open = false; }}>
            <button className="b" type="button" title="Give every line the fill speed of this one" disabled={!line} onClick={fillAll}>Use this fill speed for every line</button>
            {PUBLIC ? (
              <>
                <button className="b" type="button" title="Download the words and times as a text file" onClick={downloadSheet}>Download the song sheet</button>
                <button className="b" type="button" title="Forget your changes in this browser" disabled={!on || !(s.dirty || hasDraft(s.open!.id))}
                  onClick={() => { s.replacing = { text: 'This forgets your changes to this song in this browser. You can’t undo it.', use: () => { dropDraft(s.open!.id); reopen(); } }; draw(); }}>Go back to the published words</button>
              </>
            ) : <><label className="b file" title="Fill in words and times from an .srt, .vtt or .lrc file">Import a subtitle file
              <input type="file" className="sr" accept=".srt,.vtt,.lrc" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; importSubs(f); }} /></label>
            <button className="b" type="button" title="Download the timed words as an .srt file, ready for YouTube" disabled={!singable()} onClick={() => exportSubs()}>Export a subtitle file</button></>}
          </div>
        </details>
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
      {on ? <Table /> : s.shown && (
        <div className="empty"><img src={pink.src} alt="" width="56" height="56" /><p>{s.songs.length ? `Choose a song, or ${PUBLIC ? 'request' : 'add'} one.` : PUBLIC ? 'No songs yet.' : 'Add your first song.'}</p></div>
      )}
      <p className="sr" id="chosen" aria-live="polite">{s.chosen}</p>
      <p className="sr" aria-live="assertive">{s.moved}</p>
    </main>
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
              {named && <Heading sections={sections} k={k} box={box} />}
              {s.lines.slice(x.from, x.to).map((line, j) => <LineRow key={`line-${x.from + j}`} line={line} i={x.from + j} lift={s.drag?.k === k} />)}
            </Fragment>
          ))}
        </tbody>
      </table>
      {s.drag && s.drag.to !== s.drag.k && <div className="land" style={{ top: s.drag.y }} />}
      {!s.lines.length && <p className="blank">No words yet. Paste them, or add a line.</p>}
    </div>
  );
}

function LineRow({ line, i, lift }: { line: Line; i: number; lift: boolean }) {
  const n = i + 1;
  const late = outOfOrder(s.lines, i);
  const cls = [line.t !== null && 'timed', late && 'late', i === s.sel && 'sel', lift && 'lift'].filter(Boolean).join(' ');
  const cell = (key: 'section' | 'chords' | 'lyric', look: string, label: string, title?: string) => (
    <td><input className={look} value={line[key]} title={title} aria-label={`${label}, line ${n}`} autoComplete="off" spellCheck={false} data-k={`${key}-${i}`} data-col={key}
      readOnly={s.tapping} onFocus={() => enterCell(i)} onChange={(e) => typeIn(i, key, e.target.value)} /></td>
  );
  return (
    <tr className={cls} data-line={i}>
      <td>{toCheck(line) && <button type="button" className="look" title="Not sure about these chords. Press when you’ve checked them." aria-label={`Chords checked, line ${n}`} data-k={`look-${i}`} onClick={() => chordsChecked(i)}>?</button>}{n}</td>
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

// ---------------------------------------------------------------- sections

// A heading above each section. Dragging its grip moves the section, and a line
// shows where it will land.
let held: { id: number; x: number; from: number; y: number; on: boolean; frame: number; stop: () => void } | null = null;
let moved = false; // a drag ends in a click as well

function Heading({ sections, k, box }: { sections: Section[]; k: number; box: { current: HTMLDivElement | null } }) {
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

  const follow = () => {
    if (!held) return;
    const el = box.current!;
    const edge = el.getBoundingClientRect();
    const near = 40;
    const by = held.y < edge.top + 30 + near ? held.y - (edge.top + 30 + near) : held.y > edge.bottom - near ? held.y - (edge.bottom - near) : 0;
    if (by) el.scrollTop += clamp(by / 3, -16, 16);
    const y = held.y - edge.top + el.scrollTop;
    const heads = [...el.querySelectorAll<HTMLElement>('.head')];
    const end = isFolded() ? heads.at(-1)! : el.querySelector<HTMLElement>('#rows')!.lastElementChild as HTMLElement;
    const gaps = [...heads.slice(least).map((h, i) => ({ y: h.offsetTop, at: i + least })), { y: end.offsetTop + end.offsetHeight, at: heads.length }];
    const gap = gaps.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
    const place = gap.at > k ? gap.at - 1 : gap.at;
    if (!s.drag || s.drag.to !== place || s.drag.y !== gap.y) { s.drag = { k, to: place, y: gap.y }; draw(); }
    held.frame = requestAnimationFrame(follow);
  };
  const letGo = (grip: HTMLElement, drop: boolean) => {
    if (!held) return;
    const { on, id, frame, stop } = held;
    const place = s.drag?.to ?? k;
    held = null;
    stop();
    if (!on) return;
    cancelAnimationFrame(frame);
    s.drag = null;
    if (!drop) s.moved = 'Not moved.';
    draw();
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    if (drop && place !== k) { grip.blur(); shift(k, place); }
  };
  const onDown = (e: PointerEvent<HTMLElement>) => {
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
    held = { id: e.pointerId, x: e.clientX, from: e.clientY, y: e.clientY, on: false, frame: 0, stop: () => removeEventListener('keydown', keys, true) };
    grip.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (!held) return;
    held.y = e.clientY;
    if (held.on || Math.hypot(e.clientX - held.x, e.clientY - held.from) < 5) return;
    held.on = true;
    moved = true;
    follow();
  };

  return (
    <tr className={['head', sectionAt(sections, s.sel) === k && 'sel', s.drag?.k === k && 'lift'].filter(Boolean).join(' ')} data-section={k}>
      <td colSpan={5}>
        <div>
          {name ? (
            <button type="button" className="grip" data-k={`grip-${k}`} disabled={s.tapping} title={s.tapping ? undefined : 'Drag to move this section'} aria-label={`${name}, ${count}, section ${k - least + 1} of ${places}`}
              onClick={() => { if (moved) moved = false; else select(from); }}
              onPointerDown={onDown} onPointerMove={onMove} onPointerUp={(e) => letGo(e.currentTarget, true)} onPointerCancel={(e) => letGo(e.currentTarget, false)} onLostPointerCapture={(e) => letGo(e.currentTarget, false)}>
              <i><Glyph box="0 0 12 16" path="M4 3.5V3.5M8 3.5V3.5M4 8V8M8 8V8M4 12.5V12.5M8 12.5V12.5" /></i>{what}
            </button>
          ) : <span className="grip" title="These lines stay first. Give them a section name to move them.">{what}</span>}
          {name && step('up', -1)}{name && step('down', 1)}
        </div>
      </td>
      <td />
    </tr>
  );
}
