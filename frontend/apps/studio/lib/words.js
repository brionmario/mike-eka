// Writing song sheets, and turning pasted words into lines.
// lib/sheet.js reads them back.
import { isChordLine, parseSheet, parseTime } from '@mike-eka/shared/sheet.js';
import { keepChords, sameWords, sounds, startsWith } from './match.js';

export function formatTime(t) {
  if (t === null || !Number.isFinite(t)) return '--:--';
  const h = Math.round(t * 100); // rounded first, so 59.999 is 1:00 and not 0:60
  const rest = h % 6000;
  const secs = (rest / 100).toFixed(rest % 10 ? 2 : 1).padStart(rest % 10 ? 5 : 4, '0');
  return `${Math.floor(h / 6000)}:${secs}`;
}

// What someone types as a time: "1:05.5", "65.5", or nothing. undefined = no.
export function readTime(text) {
  const s = text.trim();
  if (!s || /^[-–: ]+$/.test(s)) return null;
  return /^(\d+:)?\d+(\.\d*)?$/.test(s) ? parseTime(s) : undefined;
}

const oneLine = (s) => (s || '').replace(/\s+/g, ' ').trim();

// Keeps everything in the old sheet that the studio doesn't edit: other header
// settings and # comments.
export function writeSheet(old, meta, lines) {
  const text = old.replace(/\r\n?/g, '\n');
  const split = text.indexOf('\n---');
  const head = split === -1 ? [] : text.slice(0, split).split('\n');
  for (const [key, value] of Object.entries(meta)) {
    const at = head.findIndex((l) => !l.trim().startsWith('#') && l.split(':')[0].trim().toLowerCase() === key && l.includes(':'));
    const line = `${key}: ${oneLine(value)}`.trimEnd();
    if ((key === 'cover' || key === 'look') && !oneLine(value)) { // most songs have neither, so there's no empty line for it
      if (at !== -1) head.splice(at, 1);
    } else if (at === -1 && key === 'cover') head.splice(head.findIndex((l) => /^\s*artist\s*:/i.test(l)) + 1 || head.length, 0, line);
    else if (at === -1) head.push(line);
    else head[at] = line;
  }
  const out = [...head, '---', ''];
  const { notes } = parseSheet(old);
  if (notes.length) out.push(...notes, '');
  for (const l of lines) {
    out.push(`[${formatTime(l.t)}${l.fill && l.fill !== 1 ? ` ${l.fill}x` : ''}] ${oneLine(l.section)}`.trimEnd());
    if (l.chords.trim()) out.push(l.chords.replace(/\t/g, ' ').trimEnd());
    // A lyric can't start like a comment or a time, or it would be read as one.
    const lyric = l.lyric.trim().replace(/^(#|\[(?=[0-9:.-]+(?:\s+[0-9.]+x)?\]))+/, '').trim();
    if (lyric) out.push(lyric);
    if (l.notes) out.push(...l.notes);
    out.push('');
  }
  return `${out.join('\n').trimEnd()}\n`;
}

export const newLine = (props) => ({ t: null, chords: '', lyric: '', section: '', ...props });

// ---------------------------------------------------------------- pasted text
//
// Two shapes are common on the web: a chord sheet, with chords above the words
// and passages of one chord a bar, and plain words with the title on top.
// sortText says what each line is, so a person can check and change it, and
// makeLines turns that into lines of the song.

const SECTION = /^(?:intro|verse|pre-?chorus|chorus|hook|refrain|inter(?:lude)?|instrumental|bridge|solo|break|outro|ending|ඉන්ට්රෝ|වර්ස්|කෝරස්|කොරස්|ඉන්ටර්|අතුරු වාදනය|අතුරු සංගීතය)(?:\s*\d{1,2})?(?:\s*(?:\(?x\s?\d\)?|\(?\d\s?x\)?))?\s*:?$/i;
// Ordinary words too, so these need a number or a colon to be a heading.
const SECTION_SI = /^(?:පදය|පද|කොටස|අන්තරාව?|හැඳින්වීම|අවසානය|ගායනය)(?:\s*\d{1,2}\s*:?|\s*:)$/;
const BRACKETS = /^[[(](.+)[\])]\s*:?$/;
const BARS = 8; // in one line of a passage

const heading = (text) => {
  const s = text.trim().replaceAll('\u200d', '');
  const inside = s.match(BRACKETS)?.[1].trim();
  return SECTION.test(inside || s) || SECTION_SI.test(inside || s) || /^\[[^\]]+\]$/.test(s)
    || /^(?:intro|verse|pre-?chorus|chorus|bridge|solo|break|outro)\b[^:]{0,12}:$/i.test(s);
};
const sectionName = (text) => (text.trim().match(BRACKETS)?.[1] || text).trim().replace(/\s*:$/, '');

// Web pages use other dashes, signs and spaces in chords. Same width, so
// nothing moves.
const chordText = (s) => s.replace(/[–—]/g, '-').replaceAll('♭', 'b').replaceAll('♯', '#');
const held = (s) => /^[-\s]+$/.test(s);
export const canBe = (text) => (held(text) ? ['chords', 'skip']
  : isChordLine(text) ? ['chords', 'section', 'skip'] : ['words', 'section', 'skip']);

function expandTabs(s) {
  let out = '';
  for (const c of s) out += c === '\t' ? ' '.repeat(8 - (out.length % 8)) : c;
  return out;
}

// The title in both scripts, one under the other, is a title and not a line to
// sing. Unless the whole song is written that way, line by line.
export function titlesOn(items) {
  const plain = (x) => x && x.t === null && ['words', 'skip'].includes(x.kind);
  const sinhala = (x) => /[\u0d80-\u0dff]/.test(x.text);
  const pair = (x, y) => plain(x) && plain(y) && sinhala(x) !== sinhala(y) && sameWords(x.text, y.text);
  const [a, b, c, d] = items;
  return c && pair(a, b) && !pair(c, d) ? [a.text.trim(), b.text.trim()] : [];
}

export function sortText(text, title = '') {
  const items = [];
  let gap = false;
  for (const line of text.replace(/\r\n?/g, '\n').replace(/[\u200b\ufeff]/g, '').split('\n')) {
    let raw = expandTabs(line.replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, ' ')).trimEnd();
    if (!raw.trim()) { gap = true; continue; }
    const timed = raw.match(/^\s*\[(\d+:\d+(?:\.\d+)?)(?:\s+[\d.]+x)?\]\s*(.*)$/);
    if (timed) {
      if (timed[2].trim()) items.push({ kind: 'words', text: timed[2].trim(), t: parseTime(timed[1]), gap });
    } else {
      if (held(chordText(raw)) || isChordLine(chordText(raw))) raw = chordText(raw);
      items.push({ kind: heading(raw) ? 'section' : canBe(raw)[0], text: raw, t: null, gap });
    }
    gap = false;
  }
  // The title on top isn't sung. A first line that only looks like the title
  // might be, so it's left out only when something else says so too.
  const [a, b] = items;
  const isTitle = (x) => title && x?.kind === 'words' && x.t === null && sameWords(x.text, title);
  if (titlesOn(items).length) a.kind = b.kind = 'skip';
  else if (isTitle(a) && items.length > 2) {
    if (b.gap || (b.kind === 'words' && startsWith(b.text, a.text))) a.kind = 'skip';
  }
  return writeOut(items.map(({ kind, text: s, t, gap: g }) => ({ kind, text: s, t, ...(g && { gap: true }) })));
}

// "First few words..../" stands for a whole part sung again.
const TIMES = /\s*[([]?\s*(?:x\s?\d|\d\s?x)\s*[)\]]?\s*$/i;
const CUT = /(?:\.{2,}|…|\/)[\s.…/|)\]]*$/;
const cutShort = (text) => CUT.test(text.replace(TIMES, ''));

// Puts the full lines where a part is only pointed at: by its first few words, or
// by its heading with nothing under it. The first line put in has `wrote`, which
// says how many there are and what was there, so it can be put back.
function writeOut(items) {
  const parts = [];
  for (const x of items) {
    if (!parts.length || x.gap || x.kind === 'section') parts.push([]);
    parts.at(-1).push(x);
  }
  const nameOf = (x) => sectionName(x.text).replace(TIMES, '').toLowerCase();
  const full = []; // the parts so far, without the ones only pointed at
  let name = '';
  return parts.flatMap((part, n) => {
    const body = part.filter((x) => x.kind === 'words' || x.kind === 'chords');
    const words = body.filter((x) => x.kind === 'words');
    const copy = (from, old, text) => from.map(({ kind, text: s }, i) => ({
      kind, text: s, t: i ? null : old?.t ?? null, ...(!i && { ...(old?.gap && { gap: true }), wrote: { n: from.length, text } }),
    }));
    if (part[0].kind === 'section') name = nameOf(part[0]);
    else if (n && parts[n - 1].some((x) => x.kind === 'words')) name = '';

    if (!body.length) {
      const over = !parts[n + 1] || parts[n + 1][0].kind === 'section';
      const from = part[0].kind === 'section' && over && full.find((x) => x.name === name);
      return from ? [...part, ...copy(from.body, null, '')] : part;
    }
    const last = body.at(-1);
    if (last.kind === 'words' && cutShort(last.text)) {
      const text = last.text.replace(TIMES, '');
      const size = sounds(text).length;
      const alone = words.length === 1;
      const from = full.filter(({ body: b, words: w }) => {
        const shorter = size < sounds(w[0].text).length;
        // The last line of a verse may just trail off, so there it has to be cut short.
        return startsWith(w[0].text, text) && (shorter || (alone && b.length > 1));
      }).sort((a, b) => b.words.length - a.words.length)[0];
      if (from) {
        if (!alone) full.push({ name, body: body.slice(0, -1), words: words.slice(0, -1) });
        const at = part.indexOf(last);
        // Its own chords go if the full lines bring theirs.
        const above = part.slice(0, at).filter((x, i) => !(i === at - 1 && x.kind === 'chords' && from.body[0].kind === 'chords'));
        const lines = copy(from.body, last, last.text);
        if (part[0].gap && !above.length) lines[0].gap = true;
        return [...above, ...lines, ...part.slice(at + 1)];
      }
    }
    if (words.length) full.push({ name, body, words });
    return part;
  });
}

// Where a section might start: at the top, and after each blank line. 'here' is
// one of those, 'could' is any other line, and '' is one that can't, such as a
// line under its heading or its chords.
export function placesFor(items) {
  let [fresh, above] = [true, ''];
  return items.map(({ kind, gap }) => {
    fresh ||= !!gap;
    if (kind === 'skip' || kind === 'intro') return '';
    const place = kind === 'section' || above === 'section' ? '' : fresh ? 'here' : kind === 'words' && above === 'chords' ? '' : 'could';
    [fresh, above] = [false, kind];
    return place;
  });
}

// What the sections might be, from the blank lines and the parts that come back:
// [{ i, name }], or [] if there's nothing to go on or some have names already.
// The part that comes back most is the chorus, even if only its first few words
// are written the second time. The other parts are verses.
export function guessSections(items) {
  if (items.some((x) => x.starts || x.kind === 'section')) return [];
  const parts = [];
  placesFor(items).forEach((place, i) => {
    if (place === 'here') parts.push({ i, words: [] });
    if (items[i].kind === 'words') parts.at(-1).words.push(items[i].text);
  });
  const sung = parts.filter((x) => x.words.length);
  // One part says nothing, and a blank line after every line isn't a new part.
  if (sung.length < 2 || sung.filter((x) => x.words.length > 1).length < sung.length / 2) return [];

  const begins = (a, b) => sameWords(a, b) || startsWith(a, b) || startsWith(b, a);
  const same = (a, b) => begins(a[0], b[0]) && (a.length < 2 || b.length < 2 || begins(a[1], b[1]));
  const groups = [];
  for (const part of sung) {
    part.group = groups.find((g) => same(g.words, part.words));
    if (!part.group) groups.push(part.group = { words: part.words, times: 0 });
    part.group.times += 1;
  }
  const most = Math.max(...groups.map((g) => g.times));
  const chorus = most > 1 && groups.find((g) => g.times === most);
  const verses = groups.filter((g) => g !== chorus);
  return parts.flatMap(({ i, group }, n) => {
    if (group) return { i, name: group === chorus ? 'Chorus' : verses.length > 1 ? `Verse ${verses.indexOf(group) + 1}` : 'Verse' };
    if (n && !parts[n - 1].group) return []; // more of the same chords
    return { i, name: !n ? 'Intro' : parts.slice(n).some((x) => x.group) ? 'Interlude' : 'Outro' };
  });
}

// The line an intro gets when the pasted words don't have one. It has no words,
// and starts when the song does.
export const INTRO = { kind: 'intro', text: 'Intro', t: 0 };
const isIntro = (name = '') => /^(?:intro|ඉන්ට්රෝ|හැඳින්වීම)/i.test(sectionName(name).replaceAll('\u200d', ''));

// Do these words start with no intro? If the first line has a time, that says so.
// Chords with no words under them at the top are an intro without its name.
export function lacksIntro(items) {
  const used = items.filter((x) => x.kind !== 'skip');
  if (used.some((x) => x.kind === 'intro' || isIntro(x.starts) || (x.kind === 'section' && isIntro(x.text)))) return false;
  const first = used.findIndex((x) => x.kind === 'words');
  if (used.filter((x) => x.kind === 'words').length < 4 || used.slice(0, first).filter((x) => x.kind === 'chords').length > 1) return false;
  return used[first].t === null || used[first].t >= 3;
}

// The sections to fill in along with an intro. The lines under it would be part
// of it, so the first of them always gets a name.
export function offerSections(items) {
  const sections = guessSections(items);
  const top = items.findIndex((x) => x.kind !== 'skip');
  return sections.length || items[top].starts || items[top].kind === 'section' ? sections : [{ i: top, name: 'Verse' }];
}

export function makeLines(items) {
  const out = [];
  let section = '';
  let run = []; // chord lines with no words under them yet
  let last = ''; // the chord a "-" is holding
  const push = (props) => {
    out.push(newLine({ section, ...props }));
    section = '';
  };
  // A passage with a chord on each line becomes a few lines of 8 bars.
  const flush = () => {
    let bars = [];
    const row = () => { if (bars.length) push({ chords: bars.join(' ') }); bars = []; };
    for (const chords of run) {
      const names = chords.trim().split(/\s+/);
      if (names.length > 1 && !held(chords)) { row(); push({ chords }); } else {
        for (const name of names) {
          if (name !== '-') bars.push(name);
          else if (bars.length || last) bars.push(bars.length ? '-' : last); // a new line says which chord it is
          if (name !== '-') last = name;
          if (bars.length === BARS) row();
        }
      }
      last = names.findLast((n) => n !== '-') || last;
    }
    row();
    run = [];
  };
  const start = (name) => {
    flush();
    if (section) push({});
    section = name;
  };
  for (const { kind, text, t, starts } of items) {
    if (kind === 'intro') { push({ section: text, t }); continue; }
    if (starts) start(starts); // picked by hand
    if (kind === 'chords') run.push(text);
    else if (kind === 'section') start(sectionName(text));
    else if (kind === 'words') {
      let chords = run.length && !held(run.at(-1)) ? run.pop() : '';
      flush();
      // Taking the indent off the words takes it off the chords as well.
      const indent = Math.min(text.length - text.trimStart().length, chords.length - chords.trimStart().length);
      chords = chords.slice(indent);
      last = chords.trim().split(/\s+/).findLast((n) => n !== '-') || last;
      push({ t: t ?? null, chords, lyric: text.trim() });
    }
  }
  flush();
  if (section) push({});
  return out;
}

export const readWords = (text, title) => makeLines(sortText(text, title));

// Two pastes, the words and a chord sheet, in either order and either one
// missing. What's in them decides which is which. `lines` has sure: false on a
// line to check, `matched` says chords were moved over, `problem` says why not.
export function readBoth(first, second) {
  if (!first.length || !second.length) return { lines: first.length ? first : second, matched: false, problem: '' };
  const has = (list) => list.some((l) => l.chords.trim());
  const sinhala = (list) => list.some((l) => /[\u0d80-\u0dff]/.test(l.lyric));
  if (has(first) !== has(second)) {
    const [sheet, words] = has(first) ? [first, second] : [second, first];
    const lines = keepChords(sheet, words);
    if (lines) return { lines, matched: true, problem: '' };
    return { lines: words, matched: false, problem: 'The chords don’t match these words, so only the words will be added.' };
  }
  const lines = sinhala(second) && !sinhala(first) ? second : first;
  return { lines, matched: false, problem: has(first) ? 'Both boxes have chords, so only one is used.' : 'Neither box has chords, so only one is used.' };
}

// A line whose chords need a look keeps this comment in its sheet until someone has.
export const CHECK = '# Check the chords on this line';
export const toCheck = (line) => !!line.notes?.includes(CHECK);
export function checked(line) {
  const notes = line.notes?.filter((x) => x !== CHECK);
  if (notes?.length) line.notes = notes;
  else delete line.notes;
}
export const keepMarks = (lines) => lines.map(({ sure, heard, ...l }) => newLine(sure === false ? { ...l, notes: [...(l.notes || []), CHECK] } : l));

// The part of a sheet below its header.
export const sheetBody = (lines) => writeSheet('\n---\n', {}, lines).split('---\n').slice(1).join('---\n');

export const stats = (lines) => {
  const sung = lines.filter((l) => l.lyric.trim() || l.chords.trim());
  return { words: sung.length, timed: sung.filter((l) => l.t !== null).length };
};

// The lines with the times auto timing found, or null if the words aren't the
// ones it was given. Unless it's `every` line, times that are there stay.
export function putTimes(lines, times, every) {
  if (lines.length !== times.length || lines.some((l, i) => l.lyric !== times[i].lyric)) return null;
  return lines.map((l, i) => ({ ...l, t: every || l.t === null ? times[i].t : l.t }));
}

// A line that starts before the timed line above it would be sung out of order.
export function outOfOrder(lines, i) {
  if (lines[i].t === null) return false;
  for (let j = i - 1; j >= 0; j--) if (lines[j].t !== null) return lines[j].t > lines[i].t;
  return false;
}
