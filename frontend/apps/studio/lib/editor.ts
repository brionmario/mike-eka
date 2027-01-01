// The open song: its lines, sections and times.
import { fixLink } from '@mike-eka/shared/requests.js';
import { FILLS, parseSheet } from '@mike-eka/shared/sheet.js';
import { audio, loadTrack, play, seek } from './player';
import { SUNG, addSection, firstPlace, moveLine, moveSection, sectionAt, sectionsOf } from './sections.js';
import { api, attempt, clamp, draw, drawNow, dropUndo, focusTable, lookOf, s, showPanel, toast, type Line } from './state';
import { PUBLIC } from './published';
import { checked, formatTime, newLine, sheetBody, stats, writeSheet } from './words.js';

export const isFolded = () => s.folded && s.lines.some((l) => l.section.trim());
export const converting = (id: string) => s.jobs.find((j) => j.kind === 'convert' && j.song === id && j.state !== 'done');
export const wordsOf = (line: Line) => line.lyric.trim() || line.chords.trim() || 'instrumental';
export const singable = () => s.lines.some((l) => l.t !== null && l.lyric.trim());

export async function openSong(id: string) {
  const data = await api(`/api/song?id=${encodeURIComponent(id)}`);
  const { meta, all } = parseSheet(data.text) as unknown as { meta: Record<string, string>; all: Line[] };
  Object.assign(s, {
    open: data, lines: all, past: [], folded: false, dirty: false, peaks: null, zoom: 1, which: 'karaoke',
    sel: Math.max(0, all.findIndex((l) => l.t === null)),
    title: meta.title || id, artist: meta.artist || '', cover: meta.cover || '', background: meta.background || 'mike-eka.png', look: lookOf(meta.look),
  });
  dropUndo();
  loadTrack();
}

// Its conversion finished while the song was open. Edits stay as they are.
export async function trackReady() {
  const { id } = s.open!;
  const data = await api(`/api/song?id=${encodeURIComponent(id)}`);
  if (s.open?.id !== id) return;
  Object.assign(s.open, { track: data.track, original: data.original, voice: data.voice });
  loadTrack();
  draw();
  const { words, timed } = stats(s.lines);
  if (words > timed) toast(`${s.title} is ready for its timing.`, { action: 'Tap to time', stay: true, go: startTiming });
}

export function startTiming() {
  if (!s.open?.track || !s.lines.some((l) => l.t === null)) return;
  s.sel = s.lines.findIndex((l) => l.t === null);
  audio.pause();
  if (s.lines.every((l) => !l.t)) seek(0); // an intro at 0:00 is as good as none
  setTapping(true);
  toast('Now the timing. Press Space to play, then Enter as each line starts.');
}

// ---------------------------------------------------------------- changes

let typing = false; // one box's typing is one step to undo

export function changed() {
  s.dirty = true;
  s.sel = clamp(s.sel, 0, Math.max(0, s.lines.length - 1));
  draw();
}

// Call before changing the lines, so Undo can bring them back.
export function remember() {
  dropUndo();
  s.past.push({ lines: structuredClone(s.lines), sel: s.sel });
  if (s.past.length > 200) s.past.shift();
}

export function undo() {
  const old = s.past.pop();
  if (!old) return;
  typing = false;
  dropUndo();
  Object.assign(s, old);
  s.reveal += 1;
  changed();
  if (document.activeElement === document.body) focusTable();
}

const sheetText = () => writeSheet(s.open!.text, { title: s.title.trim() || s.open!.id, artist: s.artist, cover: s.cover, background: s.background, look: s.look === 'stage' ? '' : s.look }, s.lines);

export function downloadSheet() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([sheetText()], { type: 'text/plain' }));
  a.download = `${s.open!.id}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const save = attempt(async () => {
  if (!s.open || !s.dirty) return true;
  const { open } = s;
  const text = sheetText();
  s.dirty = false;
  draw();
  try {
    const { version } = await api('/api/song', { json: { id: open.id, text, version: open.version } });
    Object.assign(open, { text, version });
  } catch (e) {
    s.dirty = true;
    draw();
    throw e;
  }
  const row = s.songs.find((x) => x.id === open.id);
  if (row) Object.assign(row, { title: s.title.trim() || open.id, artist: s.artist.trim(), cover: s.cover.trim(), ...stats(parseSheet(text).all) });
  draw();
  return true;
});

// From the public studio, changes go to GitHub, where someone checks them.
export const sendFix = attempt(async () => {
  if (!s.open || !(await save())) return;
  toast();
  s.fix = await fixLink(s.repo, { id: s.open.id, title: s.title.trim() || s.open.id, sheet: sheetBody(s.lines) });
  draw();
});

// ---------------------------------------------------------------- lines

export function select(i: number) {
  const line = s.lines[i];
  if (!line) return;
  s.sel = i;
  s.reveal += 1; // brings it into view
  if (document.activeElement?.id === 'table') s.chosen = `Line ${i + 1}, ${line.t === null ? 'not timed' : formatTime(line.t)}, ${wordsOf(line)}`;
  draw();
}

export function enterCell(i: number) {
  typing = false;
  select(i);
}

export function typeIn(i: number, key: 'section' | 'chords' | 'lyric', value: string) {
  if (!typing) remember();
  typing = true;
  s.lines[i][key] = value;
  if (key === 'chords') checked(s.lines[i]);
  changed();
}

export function setTime(i: number, t: number | null, { undoable = true } = {}) {
  if (undoable) remember();
  s.lines[i].t = t === null ? null : clamp(Math.round(t * 100) / 100, 0, audio.duration || Infinity);
  changed();
}

export function chordsChecked(i: number) {
  remember();
  checked(s.lines[i]);
  changed();
}

export function removeLine(i: number) {
  remember();
  s.lines.splice(i, 1);
  changed();
}

// To the next line, or the next section while only those are showing.
export function step(by: number) {
  const sections = sectionsOf(s.lines);
  select(isFolded() ? sections[sectionAt(sections, s.sel) + by]?.from ?? -1 : s.sel + by);
}

export function nudge(by: number) {
  const line = s.lines[s.sel];
  if (line && line.t !== null) setTime(s.sel, line.t + by);
}

export function focusCell(i: number, key: string) {
  s.folded = false;
  drawNow();
  document.querySelector<HTMLElement>(`#rows [data-k="${key}-${i}"]`)?.focus();
}

export function insert(at: number, props?: Partial<Line>) {
  remember();
  s.lines.splice(at, 0, newLine(props) as Line);
  s.sel = at;
  changed();
  focusCell(at, props ? 'chords' : 'lyric');
}
export const after = () => (s.lines.length ? s.sel + 1 : 0);

export function useLines(lines: Line[], sel = 0) {
  s.lines = lines;
  s.sel = sel;
  s.reveal += 1;
  changed();
}

// ---------------------------------------------------------------- sections

export function fold(on: boolean) {
  s.folded = on;
  s.reveal += 1;
  draw();
}

// Starts a section at the chosen line, or on a line of its own.
export function startSection(name: string) {
  if (s.tapping) { toast('Press Done first, then add sections.'); return; }
  const made = addSection(s.lines, s.sel, name);
  if (!made) { focusTable(); return; }
  remember();
  useLines(made.lines, made.at);
  s.moved = `${name} starts at line ${made.at + 1}.`;
  if (made.added) focusCell(made.at, SUNG.includes(name) ? 'lyric' : 'chords');
  else {
    drawNow();
    focusTable();
  }
}

// Puts section `k` at place `to`, as one step to undo.
export function shift(k: number, to: number) {
  if (s.tapping) { toast('Press Done first, then move sections.'); return; }
  const sections = sectionsOf(s.lines) as { name: string; from: number; to: number }[];
  const made = moveSection(s.lines, k, to);
  if (!made) {
    const x = sections[k];
    s.moved = !x?.name ? 'These lines have no section name, so they stay first.' : to < k ? `${x.name} is already first.` : `${x.name} is already last.`;
    draw();
    return;
  }
  const { name, from } = sections[k];
  const size = sections[k].to - from;
  const least = firstPlace(sections);
  const at = document.activeElement as HTMLElement | null;
  const [, col] = (at?.closest('#rows') && at.dataset.k?.match(/^(\w+)-\d+$/)) || [];
  const inHead = !!at?.closest('.head');
  remember();
  // The chosen line stays chosen if it's in this section. If not, its first line is.
  const within = s.sel >= from && s.sel < from + size ? s.sel - from : 0;
  useLines(made.lines, made.from + within);
  s.moved = `${name} is now section ${to - least + 1} of ${sections.length - least}.`;
  drawNow();
  if (col) document.querySelector<HTMLElement>(`#rows [data-k="${col}-${inHead ? to : s.sel}"]`)?.focus({ preventScroll: true });
  else focusTable();
  document.querySelectorAll('#rows .head')[to]?.scrollIntoView({ block: 'nearest' });
  if (made.lost) toast(`${name} moved. ${made.lost === 1 ? 'Its line needs' : `Its ${made.lost} lines need`} timing again.`, { action: 'Undo', stay: true, go: () => { undo(); focusTable(); } });
}

// Puts line `i` in section `k`, after `to` of its other lines, as one step to undo.
export function shiftLine(i: number, k: number, to: number) {
  if (s.tapping) { toast('Press Done first, then move lines.'); return; }
  const made = moveLine(s.lines, i, k, to);
  if (!made) return;
  const at = document.activeElement as HTMLElement | null;
  const col = at?.closest('#rows') && at.dataset.col;
  remember();
  useLines(made.lines, made.at);
  const sections = sectionsOf(s.lines) as { name: string }[];
  const { name } = sections[sectionAt(sections, made.at)];
  s.moved = `Line ${i + 1} is now line ${made.at + 1}${name ? `, in ${name}` : ''}.`;
  drawNow();
  if (col) document.querySelector<HTMLElement>(`#rows [data-k="${col}-${made.at}"]`)?.focus({ preventScroll: true });
  else focusTable();
  if (made.lost) toast('That line needs timing again in its new place.', { action: 'Undo', stay: true, go: () => { undo(); focusTable(); } });
}

// The chosen line, one place up or down, into the next section if need be.
export function stepLine(by: 1 | -1) {
  const sections = sectionsOf(s.lines) as { name: string; from: number; to: number }[];
  const k = sectionAt(sections, s.sel);
  if (k < 0) return;
  const { name, from, to } = sections[k];
  const at = s.sel - from + by;
  if (at >= 0 && at < to - from) { shiftLine(s.sel, k, at); return; }
  const next = sections[k + by];
  if (!next) {
    s.moved = `This line is already ${by < 0 ? 'first' : 'last'}.`;
    draw();
    return;
  }
  // A section of one line is its own place, so it goes past a line as well.
  const past = name && to - from === 1 ? 1 : 0;
  shiftLine(s.sel, k + by, by < 0 ? next.to - next.from - past : past);
}

// ---------------------------------------------------------------- fill speed

// While tapping, it's the line being sung: the one tapped last.
export const fillLine = () => (s.tapping && s.lines[s.sel - 1]?.t != null ? s.sel - 1 : s.sel);

const setFill = (line: Line, fill: number) => {
  if (fill === 1) delete line.fill;
  else line.fill = fill;
};

export function changeFill(by: 1 | -1) {
  const line = s.lines[fillLine()];
  if (!line) return;
  const now = line.fill || 1;
  const next = by > 0 ? FILLS.find((x) => x > now) : FILLS.findLast((x) => x < now);
  if (!next) return;
  remember();
  setFill(line, next);
  changed();
}

export function fillAll() {
  const fill = s.lines[fillLine()]?.fill || 1;
  remember();
  s.lines.forEach((l) => setFill(l, fill));
  changed();
  toast(`Every line now fills at ${fill}×.`, { action: 'Undo', go: () => { undo(); focusTable(); } });
}

// ---------------------------------------------------------------- tap to time

export function setTapping(on: boolean) {
  s.tapping = on && !!s.open?.track && s.lines.length > 0;
  if (on && !s.tapping) toast(s.open?.track ? 'Add some words first.' : 'This song’s track is missing.');
  if (s.tapping) {
    s.folded = false;
    showPanel('editor');
    select(s.sel);
    drawNow();
    focusTable();
  } else draw();
}

export function tap() {
  if (!s.lines[s.sel]) return;
  if (audio.paused) { play(); return; }
  const [before, line] = [s.lines[s.sel - 1], s.lines[s.sel]];
  const fill = line.t === null && !line.fill && before?.t != null && before.fill; // goes on at the same speed
  setTime(s.sel, Math.round(audio.currentTime * 10) / 10);
  if (fill) line.fill = fill;
  if (s.sel < s.lines.length - 1) select(s.sel + 1);
  else {
    setTapping(false);
    if (PUBLIC && s.repo) toast('That was the last line. Play it back to check, then send it in.', { action: 'Send it in', stay: true, go: sendFix });
    else toast('That was the last line.');
  }
}
