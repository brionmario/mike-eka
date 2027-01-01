// Auto timing: the converter works out when each line is sung.
import { remember, select, setTapping, startTiming, undo, useLines } from './editor';
import { poll } from './library';
import { busy } from './movie';
import { api, attempt, draw, focusTable, s, some, toast, type Job, type Line } from './state';
import { repeatSection } from './update.js';
import { putTimes, stats } from './words.js';

export const timingJob = (): Job | undefined => s.jobs.find((j) => j.kind === 'timing' && j.song === s.open?.id && busy(j));

// Times that are there already may have been tapped by hand, so ask first.
export function autoTime() {
  if (s.lines.some((l) => l.t !== null && l.lyric.trim())) {
    s.autoTiming = true;
    draw();
  } else findTimes(true);
}

export const findTimes = attempt(async (every: boolean) => {
  s.autoTiming = false;
  setTapping(false);
  toast();
  await api('/api/timing', { json: { id: s.open!.id, every, lines: s.lines.map((l) => ({ lyric: l.lyric, section: l.section, t: every ? null : l.t })) } });
  await poll();
});

// After lines are added to a song that has times: only those need one.
export function timeTheRest(said: string) {
  const left = s.lines.findIndex((l) => l.t === null && l.lyric.trim());
  if (left < 0) { toast(said); return; }
  select(left);
  if (s.open?.voice) toast(`${said} Auto time can find the new times and leave the others alone.`, { action: 'Auto time', stay: true, go: () => findTimes(false) });
  else if (s.open?.track) toast(`${said} The new lines need times.`, { action: 'Tap to time', stay: true, go: startTiming });
  else toast(said);
}

// For a section that's sung twice in a row.
export function repeat(k: number) {
  if (s.tapping) { toast('Press Done first, then repeat sections.'); return; }
  const { lines, from } = repeatSection(s.lines, k, s.duration || undefined) as { lines: Line[]; from: number };
  const name = lines[from].section.trim() || 'That section';
  remember();
  useLines(lines, from);
  focusTable();
  timeTheRest(`${name} is in twice now.`);
}

// Puts in the times a finished job found, as one step to undo.
export async function takeTimes() {
  const j = s.jobs.find((x) => x.kind === 'timing' && x.state === 'done' && x.song === s.open?.id);
  if (!j) return;
  s.jobs = s.jobs.filter((x) => x !== j);
  api('/api/jobs/dismiss', { json: { id: j.id } }).catch(() => {});
  const lines = putTimes(s.lines, j.times!, j.every!);
  if (!lines) {
    toast('The words changed while they were being timed, so nothing was put in. Try auto timing again.', { stay: true });
    return;
  }
  setTapping(false);
  remember();
  useLines(lines, 0);
  select(0);
  const { words, timed } = stats(lines);
  toast(`${timed === words ? 'Every line has a time.' : `${some(words - timed, 'line still needs', 'lines still need')} a time.`} Play it back to check, and move any that are off.`,
    { action: 'Undo', stay: true, go: () => { undo(); focusTable(); } });
}
