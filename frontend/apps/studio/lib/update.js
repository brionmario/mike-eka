// Changing the words of a song that has times already: a section that's sung
// again, or the words pasted once more with something put right.
import { likeness, moveChords, sounds } from './match.js';
import { sectionsOf } from './sections.js';

const sung = (l) => !!l.lyric.trim();

// Lines `from` to `to` are timed, and are sung again. Is there more room for the
// other time before them than after? `lo` to `hi` is all that's theirs. `end` is
// how long the song is.
function moreRoomBefore(lines, [from, to], [lo, hi], end) {
  const times = lines.slice(from, to).map((l) => l.t).filter((t) => t !== null);
  if (!times.length) return false;
  const steps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const usual = steps[steps.length >> 1] || 5; // how long a line takes
  const prev = lines.slice(0, lo).findLast((l) => l.t !== null);
  const next = lines.slice(hi).find((l) => l.t !== null);
  const before = times[0] - (prev ? prev.t + (sung(prev) ? usual : 0) : 0);
  return before > (next ? next.t : end) - times.at(-1) - usual;
}

// Puts section `k` in again, with no times yet, on the side with more room. The
// ones that are timed may be the second time it's sung. `from` is where it went.
export function repeatSection(lines, k, end = Infinity) {
  const { from, to } = sectionsOf(lines)[k];
  const copy = lines.slice(from, to).map((l) => ({ ...l, t: null }));
  const at = moreRoomBefore(lines, [from, to], [from, to], end) ? from : to;
  return { lines: lines.toSpliced(at, 0, ...copy), from: at };
}

// The same song pasted again. Lines that are still there keep their times, and
// their chords and sections if the paste has none. The others are new, or go.
// Returns null if it isn't mostly the same song, in the same letters.
export function updateWords(old, pasted, end = Infinity) {
  const A = old.map((l, i) => ({ l, i, s: sounds(l.lyric) })).filter((x) => sung(x.l));
  const B = pasted.map((l, i) => ({ l, i, s: sounds(l.lyric) })).filter((x) => sung(x.l));
  const sinhala = (list) => list.some((x) => /[\u0d80-\u0dff]/.test(x.l.lyric));
  if (!A.length || !B.length || sinhala(A) !== sinhala(B)) return null;

  // The pairs that are most alike, in order.
  const like = A.map((a) => B.map((b) => (a.l.lyric.trim() === b.l.lyric.trim() ? 1.01 : likeness(a.s, b.s))));
  const best = Array.from({ length: A.length + 1 }, () => Array(B.length + 1).fill(0));
  const pair = (i, j) => (like[i - 1][j - 1] >= 0.6 ? best[i - 1][j - 1] + like[i - 1][j - 1] : -1);
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) best[i][j] = Math.max(best[i - 1][j], best[i][j - 1], pair(i, j));
  }
  const was = new Map(); // a pasted line's place, and the old one's
  for (let i = A.length, j = B.length; i && j;) {
    if (best[i][j] === pair(i, j)) was.set(B[--j].i, A[--i].i);
    else if (best[i][j] === best[i - 1][j]) i--;
    else j--;
  }
  if (was.size < A.length / 2) return null;

  // Intros and breaks have no words to go by, so they follow the line above.
  const kept = new Set(was.values());
  const rests = new Map();
  let above = -1;
  old.forEach((l, i) => {
    if (kept.has(i)) above = i;
    else if (!sung(l)) rests.set(above, [...(rests.get(above) || []), l]);
  });

  const names = pasted.some((l) => sung(l) && l.section.trim());
  const lines = [];
  const fresh = [];
  const add = (l, isNew = false) => { lines.push(l); fresh.push(isNew); };
  const rest = (i, from) => {
    const mine = rests.get(i) || [];
    let n = 0;
    while (pasted[from + n] && !sung(pasted[from + n])) n++;
    if (!n) mine.forEach((l) => add(l));
    pasted.slice(from, from + n).forEach((l, k) => add({ ...mine[k], ...l, t: l.t ?? mine[k]?.t ?? null, chords: l.chords.trim() ? l.chords : mine[k]?.chords || '' }));
    return from + n;
  };
  for (let j = rest(-1, 0); j < pasted.length;) {
    const b = pasted[j];
    const i = was.get(j);
    if (i === undefined) {
      add(b, sung(b));
      j++;
      continue;
    }
    const a = old[i];
    const chords = b.chords.trim() || !a.chords.trim() ? b.chords : a.lyric === b.lyric ? a.chords : moveChords([a], b);
    add({ ...a, lyric: b.lyric, chords, section: names ? b.section : a.section, t: b.t ?? a.t });
    j = rest(i, j + 1);
  }
  const added = fresh.filter(Boolean).length;
  twice(lines, fresh, end);
  return { lines, kept: was.size, added, gone: A.length - was.size };
}

// New lines right beside the same ones with times: it's sung twice, and which
// time those are depends on where there's room.
function twice(lines, fresh, end) {
  const same = (a, b) => sung(a) && a.lyric.trim() === b.lyric.trim();
  for (let i = 0; i < lines.length; i++) {
    if (!fresh[i] || fresh[i - 1]) continue;
    let n = 1;
    while (fresh[i + n]) n++;
    const beside = [i - n, i + n].find((at) => at >= 0 && at + n <= lines.length
      && Array.from({ length: n }, (_, k) => k).every((k) => !fresh[at + k] && same(lines[at + k], lines[i + k])));
    if (beside !== undefined) {
      const first = Math.min(i, beside);
      if (!lines[first + n].section.trim()) lines[first + n] = { ...lines[first + n], section: lines[first].section };
      else if (!lines[first].section.trim()) lines[first] = { ...lines[first], section: lines[first + n].section };
      const early = moreRoomBefore(lines, [beside, beside + n], [first, first + 2 * n], end);
      if (early !== i < beside) {
        for (let k = 0; k < n; k++) {
          const [a, b] = [lines[first + k], lines[first + n + k]];
          [lines[first + k], lines[first + n + k]] = [{ ...b, section: a.section }, { ...a, section: b.section }];
        }
      }
    }
    i += n;
  }
}
