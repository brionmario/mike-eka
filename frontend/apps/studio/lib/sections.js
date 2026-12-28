// Moving a whole section of a song. A section starts at a line with a section
// name and runs to the next one, so nothing about it is stored but its lines.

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
  const last = before.findLast((l) => l.t !== null)?.t ?? -Infinity;
  const next = after.find((l) => l.t !== null)?.t ?? Infinity;
  const fits = !times.length || (last <= Math.min(...times) && Math.max(...times) <= next);
  if (!fits) moved = moved.map((l) => ({ ...l, t: null }));
  return { lines: [...before, ...moved, ...after], from: before.length, lost: fits ? 0 : times.length };
}
