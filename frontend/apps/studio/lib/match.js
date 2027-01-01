// Matching the same song written two ways: Sinhala, and English letters.
// Spelling in English letters varies, vowels most of all, so words are compared
// by the rough sound of their consonants. මැණිකේ and "manike" are both "mnk".

const SINHALA = {
  ක: 'k', ඛ: 'k', ග: 'g', ඝ: 'g', ඟ: 'g', ඞ: 'n', ච: 'c', ඡ: 'c', ජ: 'j', ඣ: 'j', ඤ: 'n', ඥ: 'n', ඦ: 'j',
  ට: 't', ඨ: 't', ඩ: 'd', ඪ: 'd', ණ: 'n', ඬ: 'd', ත: 't', ථ: 't', ද: 'd', ධ: 'd', න: 'n', ඳ: 'd',
  ප: 'p', ඵ: 'p', බ: 'b', භ: 'b', ම: 'm', ඹ: 'b', ය: 'y', ර: 'r', ල: 'l', ව: 'v', ශ: 's', ෂ: 's', ස: 's',
  හ: 'h', ළ: 'l', ෆ: 'p', 'ං': 'n',
};
const LATIN = { q: 'k', c: 'k', f: 'p', w: 'v', x: 'k', z: 's' };
const HAL = '\u0dca';
const JOINER = '\u200d';

// Every consonant sound in a line, with where it is in the text.
export function sounds(text) {
  const out = [];
  const add = (c, at, word, tight = true) => {
    const last = out.at(-1);
    // "nd" and ඳ sound the same, as do "mb" and ඹ, "ng" and ඟ.
    if (tight && last && last.word === word && last.end === at && ((last.c === 'n' && 'dg'.includes(c)) || (last.c === 'm' && c === 'b'))) out.pop();
    out.push({ c, at, word, end: at + 1 });
  };
  for (const m of text.matchAll(/\S+/g)) {
    const word = m.index;
    const w = m[0].toLowerCase();
    for (let i = 0; i < w.length; i++) {
      const last = out.at(-1);
      const joined = last && last.word === word && last.end === word + i;
      if (SINHALA[w[i]]) {
        const c = SINHALA[w[i]];
        // A bare letter has a vowel in it, so only these leave two consonants touching.
        const tight = [HAL, JOINER, 'ං'].includes(w[i - 1]);
        if (joined && tight && last.c === c) last.end = word + i + 1;
        else add(c, word + i, word, tight);
      } else if (w[i] === HAL || w[i] === JOINER) {
        if (joined) last.end = word + i + 1; // nothing sung between these two consonants
      } else if (/[b-df-hj-np-tv-z]/.test(w[i])) {
        if (w[i] === 'h' && joined && 'kgcjtdpbs'.includes(last.c)) last.end++; // th, dh, sh...
        else if (w[i] === 'c' && w[i + 1] === 'h') { add('c', word + i, word); out.at(-1).end++; i++; }
        else {
          const c = LATIN[w[i]] || w[i];
          if (joined && last.c === c) last.end++;
          else add(c, word + i, word);
        }
      }
    }
  }
  return out;
}

// Fewest sounds to add, drop or change to turn a into b, and which go together.
function align(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (__, j) => (i ? (j ? 0 : i) : j)));
  const swap = (i, j) => (a[i].c === b[j].c ? 0 : 1.2);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j - 1] + swap(i - 1, j - 1), d[i - 1][j] + 1, d[i][j - 1] + 1);
  }
  const pairs = new Map();
  for (let i = a.length, j = b.length; i && j;) {
    if (d[i][j] === d[i - 1][j - 1] + swap(i - 1, j - 1)) { pairs.set(--i, --j); } else if (d[i][j] === d[i - 1][j] + 1) i--;
    else j--;
  }
  return { cost: d[a.length][b.length], pairs };
}

export const likeness = (a, b) => (a.length || b.length ? 1 - align(a, b).cost / Math.max(a.length, b.length) : 0);

// Is this line the same words as that one, whichever letters each is in?
export const sameWords = (a, b) => likeness(sounds(a), sounds(b)) >= 0.75;
export const startsWith = (line, start) => {
  const s = sounds(start);
  return s.length > 3 && likeness(sounds(line).slice(0, s.length), s) >= 0.75;
};

const segments = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('si', { granularity: 'grapheme' }) : null;
// Where each letter starts, vowel signs and joined letters included with it.
function letters(text) {
  const starts = segments ? [...segments.segment(text)].map((x) => x.index) : [...text].map((_, i) => i);
  // Some browsers split a joined letter after its joiner. It's still one.
  return starts.filter((i) => text[i].trim() && text[i - 1] !== JOINER);
}

// Put the chords of some lines over other words that sound the same.
export function moveChords(from, to) {
  const target = to.lyric;
  const b = sounds(target);
  const a = [];
  const chords = [];
  for (const line of from) {
    const own = sounds(line.lyric);
    const base = a.length;
    a.push(...own);
    for (const m of line.chords.matchAll(/\S+/g)) {
      // The syllable under this column: in a gap, that's the start of the next word.
      const rest = line.lyric.slice(m.index);
      if (!rest.trim()) { chords.push({ name: m[0], after: base + own.length }); continue; }
      const at = m.index + (rest.length - rest.trimStart().length);
      const word = line.lyric.slice(0, at + 1).search(/\S+$/);
      let k = own.findLastIndex((x) => x.word === word && x.at <= at);
      const first = k === -1 || own.findIndex((x) => x.word === word) === k;
      if (k === -1) k = own.findIndex((x) => x.at >= at);
      chords.push({ name: m[0], k: base + (k === -1 ? own.length : k), first });
    }
  }
  const { pairs } = align(a, b);
  const starts = letters(target);
  let row = '';
  for (const chord of chords) {
    let col = target.length + 1;
    if (chord.after !== undefined) {
      // It came after the end of its line: before the next line's words, or at the very end.
      let k = chord.after;
      while (k < a.length && !pairs.has(k)) k++;
      if (k < a.length) col = b[pairs.get(k)].word - 1;
    } else {
      let k = chord.k;
      while (k < a.length && !pairs.has(k)) k++;
      if (k < a.length) {
        const hit = b[pairs.get(k)];
        const firstInWord = b.find((x) => x.word === hit.word) === hit;
        col = chord.first && firstInWord ? hit.word : hit.at;
      }
    }
    const free = row ? row.length + 1 : 0;
    const spot = starts.filter((x) => x <= Math.max(col, 0)).at(-1) ?? 0;
    // Chords need a space between them, so a crowded one sits a touch later.
    row = row.padEnd(Math.max(free, col > target.length ? col : spot)) + chord.name;
  }
  return row;
}

// `sheet` has the chords, `words` has the words to show. One line of either can
// be up to three of the other. Returns null when they don't seem to be the same
// song. A line it isn't sure of has sure: false, and `heard` is what it matched.
export function keepChords(sheet, words) {
  const A = sheet.map((l, i) => ({ ...l, i })).filter((l) => l.lyric.trim());
  const B = words.map((l, i) => ({ ...l, i })).filter((l) => l.lyric.trim());
  if (!A.length || !B.length) return null;
  const sa = A.map((l) => sounds(l.lyric));
  const sb = B.map((l) => sounds(l.lyric));
  // A new section, or a break, between two lines means they aren't one line.
  const together = (list, from, n) => list.slice(from + 1, from + n).every((l, k) => !l.section && l.i === list[from + k].i + 1);
  const best = Array.from({ length: A.length + 1 }, () => Array(B.length + 1).fill(null));
  best[0][0] = { cost: 0 };
  for (let i = 0; i <= A.length; i++) {
    for (let j = 0; j <= B.length; j++) {
      if (!best[i][j]) continue;
      for (const [m, n] of [[1, 1], [2, 1], [3, 1], [1, 2], [1, 3], [1, 0], [0, 1]]) {
        if (i + m > A.length || j + n > B.length || (m > 1 && !together(A, i, m)) || (n > 1 && !together(B, j, n))) continue;
        const x = sa.slice(i, i + m).flat();
        const y = sb.slice(j, j + n).flat();
        const step = m && n ? align(x, y).cost + 0.3 * (m + n - 2) : 0.6 * (x.length + y.length) + 1;
        const cost = best[i][j].cost + step;
        if (!best[i + m][j + n] || cost < best[i + m][j + n].cost) best[i + m][j + n] = { cost, m, n };
      }
    }
  }
  const groups = [];
  for (let i = A.length, j = B.length; i || j;) {
    const { m, n } = best[i][j];
    i -= m;
    j -= n;
    groups.unshift({ a: A.slice(i, i + m), b: B.slice(j, j + n), like: m && n ? likeness(sa.slice(i, i + m).flat(), sb.slice(j, j + n).flat()) : 0 });
  }
  const matched = groups.filter((g) => g.like >= 0.5).reduce((sum, g) => sum + g.b.length, 0);
  if (matched < B.length / 2) return null;

  const out = [];
  let ai = 0;
  let bi = 0;
  // Breaks sit between lines, on either side. The sheet's have the chords.
  const breaks = (toA, toB) => {
    const mine = sheet.slice(ai, toA).filter((l) => !l.lyric.trim());
    const theirs = words.slice(bi, toB).filter((l) => !l.lyric.trim());
    if (mine.length) out.push(...mine.map((l, k) => ({ ...l, t: l.t ?? theirs[k]?.t ?? null, sure: true })));
    else out.push(...theirs.map((l) => ({ ...l, sure: true })));
  };
  for (const { a, b, like } of groups) {
    const toA = a.length ? a[0].i : ai;
    const toB = b.length ? b[0].i : bi;
    breaks(toA, toB);
    ai = a.length ? a.at(-1).i + 1 : toA;
    bi = b.length ? b.at(-1).i + 1 : toB;
    const heard = a.map((l) => l.lyric).join(' / ');
    const sure = like >= 0.6;
    const comments = [...a, ...b].flatMap((l) => l.notes || []);
    const strip = ({ i, notes, ...l }) => (l.lyric === (b[0] || a[0]).lyric && comments.length ? { ...l, notes: comments } : l);
    if (!b.length) out.push(...a.map((l) => ({ ...strip(l), sure: false, heard: '' }))); // only in the sheet: kept as it was
    else if (!a.length) out.push(...b.map((l) => ({ ...strip(l), sure: false, heard: '' })));
    else if (b.length === 1) {
      const chords = moveChords(a, b[0]);
      out.push({ ...strip(b[0]), t: b[0].t ?? a[0].t, section: a[0].section || b[0].section, chords, sure, heard });
    } else {
      // One line of the sheet is several lines here, so share its chords out.
      const whole = b.map((l) => l.lyric).join(' ');
      const chords = moveChords(a, { lyric: whole });
      let at = 0;
      const rows = b.map(() => '');
      const ends = b.map((l) => { at += l.lyric.length + 1; return at; });
      for (const m of chords.matchAll(/\S+/g)) {
        const k = Math.min(b.length - 1, ends.filter((e) => e <= m.index).length);
        rows[k] = rows[k].padEnd(m.index - (k ? ends[k - 1] : 0)) + m[0];
      }
      out.push(...b.map((l, k) => ({ ...strip(l), t: l.t ?? (k ? null : a[0].t), section: k ? l.section : a[0].section || l.section, chords: rows[k], sure, heard })));
    }
  }
  breaks(sheet.length, words.length);
  return out;
}
