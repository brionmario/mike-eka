// Moving a whole section of a song, or one line. A section starts at a line with a section
// name and runs to the next one, so nothing about it is stored but its lines.

import { newLine } from './words.js';

// The names to pick from. Sung ones start at a line that has its words already.
// The others are mostly played, so they get a line of their own.
export const SUNG = ['Verse', 'Pre-chorus', 'Chorus', 'Bridge'];
export const PLAYED = ['Intro', 'Interlude', 'Solo', 'Outro'];
export const PASTED = [...SUNG, 'Intro', 'Outro']; // for lines that have words

const named = (line) => !!line.section.trim();

// [{ name, from, to }], `to` being one past its last line. Lines above the
// first name are a section called ''.
export function sectionsOf(lines) {
  const out = [];
  lines.forEach((line, i) => {
    if (!i || named(line)) out.push({ name: line.section.trim(), from: i, to: i });
    out.at(-1).to = i + 1;
  });
  return out;
}

export const sectionAt = (sections, i) => sections.findIndex((x) => i >= x.from && i < x.to);

// Lines above the first name stay on top: under another section they'd become
// part of it.
export const firstPlace = (sections) => (sections[0]?.name === '' ? 1 : 0);

// Starts a section called `name`: at line `i` if it's a sung one, or on a new line
// below it. An intro's line goes on top. Returns null if nothing would change.
export function addSection(lines, i, name) {
  if (SUNG.includes(name) && lines[i]) {
    if (lines[i].section.trim() === name) return null;
    return { lines: lines.map((l, j) => (j === i ? { ...l, section: name } : l)), at: i, added: false };
  }
  const at = name === 'Intro' || !lines.length ? 0 : i + 1;
  return { lines: lines.toSpliced(at, 0, newLine({ section: name })), at, added: true };
}

// Puts section `k` at place `to`. The recording hasn't changed, so its times
// are kept only if the song still runs in order there. Otherwise that section,
// and no other, loses them: `lost` says how many.
// Returns null if nothing would move.
export function moveSection(lines, k, to) {
  const sections = sectionsOf(lines);
  const least = firstPlace(sections);
  if (!sections[k] || k < least || to < least || to >= sections.length || to === k) return null;
  const order = sections.filter((_, i) => i !== k);
  const before = order.slice(0, to).flatMap((x) => lines.slice(x.from, x.to));
  const after = order.slice(to).flatMap((x) => lines.slice(x.from, x.to));
  let moved = lines.slice(sections[k].from, sections[k].to);

  const times = moved.map((l) => l.t).filter((t) => t !== null);
  const fits = inTime(before, times, after);
  if (!fits) moved = moved.map((l) => ({ ...l, t: null }));
  return { lines: [...before, ...moved, ...after], from: before.length, lost: fits ? 0 : times.length };
}

function inTime(before, times, after) {
  const last = before.findLast((l) => l.t !== null)?.t ?? -Infinity;
  const next = after.find((l) => l.t !== null)?.t ?? Infinity;
  return !times.length || (last <= Math.min(...times) && Math.max(...times) <= next);
}

// Puts line `i` in section `k`, with `at` of that section's other lines above it.
// It joins that section, and the one it left keeps its name. A section's only
// line, such as a break, takes the name along instead. Its time is kept or lost
// as in moveSection. Returns null if nothing would move.
export function moveLine(lines, i, k, at) {
  const groups = sectionsOf(lines).map((x) => ({ name: x.name, lines: lines.slice(x.from, x.to) }));
  const own = sectionAt(sectionsOf(lines), i);
  if (own < 0 || !groups[k]) return null;
  const line = lines[i];
  const alone = !!groups[own].name && groups[own].lines.length === 1;
  if (alone && k === own) return null;
  groups[own].lines = groups[own].lines.filter((l) => l !== line);
  groups[k].lines.splice(at, 0, line);

  const order = [];
  for (const { name, lines: its } of groups) {
    const first = its.find((l) => !alone || l !== line);
    for (const l of its) {
      const section = l === first ? name : alone && l === line ? line.section : '';
      order.push(l.section.trim() === section.trim() ? l : { ...l, section });
    }
  }
  if (order.every((l, j) => l === lines[j])) return null;
  const to = groups.slice(0, k).reduce((n, g) => n + g.lines.length, 0) + groups[k].lines.indexOf(line);
  const fits = inTime(order.slice(0, to), line.t === null ? [] : [line.t], order.slice(to + 1));
  if (!fits) order[to] = { ...order[to], t: null };
  return { lines: order, at: to, lost: fits ? 0 : 1 };
}
