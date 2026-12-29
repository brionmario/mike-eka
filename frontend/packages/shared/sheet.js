// Song sheets: a plain-text format, described in songs/_template.txt.
// Runs in the browser and in Node (build.mjs).

const CHORD = /^(N\.?C\.?|[A-G][#b]?(?:maj|min|dim|aug|sus|add|m|M|\+|°|ø)?[0-9]*(?:(?:maj|min|dim|aug|sus|add|no)?[0-9]+)*(?:\/[A-G][#b]?)?)$/;

export function parseTime(s) {
  const [a, b] = s.trim().split(':');
  return b === undefined ? parseFloat(a) : parseInt(a, 10) * 60 + parseFloat(b);
}

export function isChordLine(line) {
  const words = line.trim().split(/\s+/).filter(Boolean);
  // "-" holds the chord before it for another bar.
  return words.some((w) => w !== '-') && words.every((w) => w === '-' || CHORD.test(w));
}

// How fast a line's highlight fills. 1 is the guess in singingTime.
export const FILLS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.5, 3];
const readFill = (s) => {
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.min(FILLS.at(-1), Math.max(FILLS[0], Math.round(n * 100) / 100)) : 1;
};

// `lines` are the timed ones, in singing order. `all` is every line as written,
// with t: null for a line marked [--:--], which hasn't been timed yet.
// Text nothing reads (# comments) is kept as `notes`, so saving can't lose it.
export function parseSheet(text) {
  text = text.replace(/\r\n?/g, '\n');
  const meta = {};
  let body = text;
  const split = text.indexOf('\n---');
  if (split !== -1) {
    for (const raw of text.slice(0, split).split('\n')) {
      const line = raw.trim();
      const colon = line.indexOf(':');
      if (!line || line.startsWith('#') || colon < 1) continue;
      meta[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
    }
    body = text.slice(split + 4);
  }

  const all = [];
  const notes = [];
  let cur = null;
  for (const raw of body.split('\n')) {
    if (!raw.trim()) continue;
    if (raw.trimStart().startsWith('#')) {
      if (cur) (cur.notes ||= []).push(raw.trim());
      else notes.push(raw.trim());
      continue;
    }
    const stamp = raw.match(/^\s*\[([0-9:.]+|--:--)(?:\s+([0-9.]+)x)?\]\s*(.*)$/);
    if (stamp) {
      const t = parseTime(stamp[1]);
      cur = { t: Number.isFinite(t) ? t : null, chords: '', lyric: '', section: stamp[3].trim() };
      const fill = readFill(stamp[2]);
      if (fill !== 1) cur.fill = fill;
      all.push(cur);
    } else if (cur) {
      // Leading spaces on a chord line place each chord over its syllable.
      if (!cur.chords && isChordLine(raw)) cur.chords = raw.trimEnd();
      else if (!cur.lyric) cur.lyric = raw.trim();
      else (cur.notes ||= []).push(`# ${raw.trim()}`);
    }
  }
  return { meta, lines: timedLines(all), all, notes };
}

// The lines that can be shown, in singing order. If a section's first line has
// no time yet, its name goes to the first line that has. Where the next line to
// sing has no time, `then` is that line.
export function timedLines(all) {
  const out = [];
  let name = '';
  all.forEach((l, i) => {
    name = l.section.trim() || name;
    if (l.t === null) return;
    const then = nextUntimed(all, i);
    out.push({ ...l, section: name, ...(then && { then }) });
    name = '';
  });
  return out.sort((a, b) => a.t - b.t);
}

function nextUntimed(all, i) {
  let section = '';
  for (const l of all.slice(i + 1)) {
    section = l.section.trim() || section;
    if (l.lyric.trim()) return l.t === null ? { lyric: l.lyric, chords: l.chords, section } : null;
  }
  return null;
}

export function chordsAt(chordLine) {
  return [...chordLine.matchAll(/\S+/g)].map((m) => ({ chord: m[0], column: m.index }));
}

export function activeLine(lines, t) {
  let at = -1;
  for (let i = 0; i < lines.length && lines[i].t <= t; i++) at = i;
  return at;
}

// Sheets only say when a line starts, so guess how long it takes to sing:
// about half a second per syllable, and never past the start of the next line.
// A line's `fill` makes that faster or slower.
export function singingTime(line, end) {
  const letters = line.lyric.replace(/\s+/g, '');
  const syllables = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter('si', { granularity: 'grapheme' }).segment(letters)].length
    : letters.length;
  const latin = /[a-z]/i.test(letters);
  const room = (end - line.t) * 0.95;
  const guess = Math.min(room, 0.6 + syllables * (latin ? 0.2 : 0.45));
  return Math.max(0.4, Math.min(room, guess / (line.fill || 1)));
}

// Who to name under a song's title: the original singer, the cover artist, or both.
export const credit = ({ artist, cover }) => [artist, cover && `cover by ${cover}`].filter(Boolean).join(' · ');
