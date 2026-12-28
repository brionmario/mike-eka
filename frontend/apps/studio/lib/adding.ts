// Adding a song, pasting words, and subtitle files.
import { after, changed, remember, setTapping, startTiming, useLines } from './editor';
import { goTo, poll, refresh, show } from './library';
import { keepChords } from './match.js';
import { audio } from './player';
import { api, attempt, draw, drawNow, focusTable, newAdd, s, showPanel, some, toast, type Job, type Line, type List } from './state';
import { keepMarks, makeLines, newLine, readBoth, sheetBody, sortText, stats, titlesOn } from './words.js';

const guessTitle = (f: File) => f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();

export function chooseFile(f?: File | null) {
  if (!f) return;
  // The title we filled in follows the file; one that was typed stays.
  if (!s.add.title.trim() || (s.file && s.add.title === guessTitle(s.file))) s.add.title = guessTitle(f);
  s.file = f;
  s.wantedFile = '';
  readDraft();
}

export const describe = (lines: Line[], left = 0) => {
  const sung = lines.filter((l) => l.lyric).length;
  const chorded = lines.filter((l) => l.lyric && l.chords).length;
  const sections = lines.filter((l) => l.section).length;
  const unsure = lines.filter((l) => l.sure === false).length;
  return [some(sung, 'line of words', 'lines of words'), chorded && some(chorded, 'has chords', 'have chords'),
    lines.length > sung && some(lines.length - sung, 'instrumental line', 'instrumental lines'), sections && some(sections, 'section', 'sections'),
    left && `${left} left out`, unsure && `${unsure} to check`].filter(Boolean).join(', ');
};
const leftOut = (lists: List[]) => lists.flatMap((l) => l.items).filter((x) => x.kind === 'skip').length;

// The words and chords pasted with a new song, read as they're typed.
let reading: ReturnType<typeof setTimeout>;
export function readDraft() {
  clearTimeout(reading);
  const title = s.add.title.trim();
  const lists: List[] = [['Words', s.add.words], ['Chord sheet', s.add.chords]].map(([name, text], i) => {
    const old = s.draft.lists[i];
    // Lines someone has sorted by hand stay sorted while the title changes.
    return old?.text === text && (old.title === title || old.touched) ? old : { name, text, title, items: sortText(text, title) };
  });
  const [first, second] = lists.map((l) => makeLines(l.items) as Line[]);
  const { lines, matched, problem } = readBoth(first, second) as { lines: Line[]; matched: boolean; problem: string };
  const any = lists.some((l) => l.items.length);
  s.draft = {
    lists, lines, matched, problem, any,
    said: any ? [describe(lines, leftOut(lists)), problem].filter(Boolean).join('. ') : 'You can also add these later.',
    // Offered, never filled in: the title is theirs to choose.
    titles: !title || (s.file && title === guessTitle(s.file)) ? [...new Set(lists.flatMap((l) => titlesOn(l.items)))].filter((t) => t !== title) : [],
  };
  keepTyped();
  draw();
}

export function typeAdd(change: Partial<typeof s.add>) {
  Object.assign(s.add, change);
  if ('from' in change || 'keep' in change || 'best' in change) s.problem = '';
  if ('title' in change || 'words' in change || 'chords' in change) {
    clearTimeout(reading);
    reading = setTimeout(readDraft, 200);
  }
  keepTyped();
  draw();
}

// Everything typed in Add a song outlives a reload of this tab. A chosen file
// can't, so its name is kept to ask for it again.
export function keepTyped() {
  if (s.forSong) return;
  try {
    sessionStorage.setItem('add', JSON.stringify({ ...s.add, file: s.file?.name || s.wantedFile, adding: s.adding }));
  } catch { /* private window, or far too long: it's still in the box */ }
}
export function bringBackTyped() {
  try {
    const { file, adding, ...add } = JSON.parse(sessionStorage.getItem('add') || '{}');
    Object.assign(s.add, add);
    s.wantedFile = file || '';
    return !!adding;
  } catch { return false; }
}

// For a new song, or to give one that's still waiting its track.
export function openAdd(song: string | null = null) {
  if (s.adding) return;
  Object.assign(s, { forSong: song, adding: true, problem: '' });
  readDraft();
}
export function closeAdd() {
  s.adding = false;
  keepTyped();
  draw();
}

// A link that won't download: carry on with a file, for the same song.
export const useFile = attempt(async (j: Job) => {
  if (j.song) {
    goTo(j.song);
    await show(); // saves the open song first
    if (s.open?.id !== j.song) return;
  } else if (!s.add.title.trim()) s.add.title = j.title;
  await api('/api/jobs/dismiss', { json: { id: j.id } });
  await poll();
  s.add.from = 'file';
  openAdd(j.song || null);
});

export async function sendSong() {
  const { add, file, forSong } = s;
  const link = add.link.trim();
  const title = add.title.trim();
  const byLink = add.from === 'link';
  const problem = (text: string, field?: string) => {
    s.problem = text;
    draw();
    if (field) document.getElementById(field)?.focus();
  };
  if (byLink && !link) return problem('Paste a YouTube link.', 'link');
  if (!byLink && !file) return problem('Choose a song file.', 'file');
  if (!title && !forSong) return problem('Give the song a title.', 'new-title');
  problem('');
  readDraft();
  const words = new Blob(!forSong && s.draft.lines.length ? [sheetBody(keepMarks(s.draft.lines))] : []);
  if (words.size > 256 * 1024) return problem('Those words are too long for one song.', 'new-words');
  const q = new URLSearchParams({ title, artist: add.artist.trim(), cover: add.cover.trim() });
  if (add.keep) q.set('keep', '1');
  else if (add.best) q.set('best', '1');
  if (byLink) q.set('link', link);
  else q.set('name', file!.name);
  if (words.size) q.set('words', String(words.size));
  if (forSong) q.set('song', forSong);
  s.sending = true;
  draw();
  try {
    // The words go first, then the song, so either both arrive or neither does.
    const { song } = await api(`/api/convert?${q}`, { body: new Blob([words, byLink ? (words.size ? '' : ' ') : file!]) });
    Object.assign(s, { add: newAdd(), file: null, wantedFile: '', forSong: null, adding: false });
    readDraft();
    await poll();
    if (words.size) {
      await refresh();
      if (!s.open) goTo(song);
      else toast(`The words of ${title} are saved while its track is made.`, { action: 'Open it', go: () => goTo(song) });
    }
  } catch (e) {
    problem((e as Error).message);
  } finally {
    s.sending = false;
    draw();
  }
  return undefined;
}

// ---------------------------------------------------------------- paste words
//
// Paste, check what each line was taken for, and, when only one version has
// the chords, check where they landed on the other.

export const pastedLines = () => s.paste.lists.map((l) => makeLines(l.items) as Line[]);

export function openPaste() {
  Object.assign(s.paste, { adding: false, step: 1 });
  s.pasting = true;
  draw();
}
export function checkDraft() {
  readDraft();
  Object.assign(s.paste, { lists: s.draft.lists, adding: true, step: 2 });
  s.pasting = true;
  sorted();
}
export function closePaste() {
  s.pasting = false;
  draw();
}
export function pasteStep(step: number) {
  s.paste.step = step;
  if (step === 2) sorted();
  else draw();
}

export function setKind(list: List, item: List['items'][number], kind: string) {
  item.kind = kind;
  list.touched = true;
  sorted();
}

// What the lines come to, and what can be done with them.
function sorted() {
  const p = s.paste;
  if (p.adding) {
    readDraft();
    p.matched = s.draft.matched ? s.draft.lines : null;
    p.said = s.draft.said;
    draw();
    return;
  }
  const [lines] = pastedLines();
  p.said = describe(lines, leftOut(p.lists));
  // Words already here: what should happen to them?
  if (stats(s.lines).words) {
    const hasChords = (list: Line[]) => list.some((l) => l.lyric.trim() && l.chords.trim());
    p.mine = hasChords(s.lines);
    p.one = p.mine !== hasChords(lines) && lines.some((l) => l.lyric) && s.lines.some((l) => l.lyric.trim());
    const had = p.matched;
    p.matched = (!p.one ? null : p.mine ? keepChords(s.lines, lines) : keepChords(lines, s.lines)) as Line[] | null;
    if (!p.how || (p.how === 'match' && !p.matched) || (p.matched && !had)) p.how = p.matched ? 'match' : 'replace';
  }
  draw();
}

export function pasteNext() {
  const p = s.paste;
  if (p.step === 1) {
    p.lists = [{ items: sortText(p.text, s.title) }];
    if (!p.lists[0].items.length) { document.getElementById('paste-text')?.focus(); return; }
    Object.assign(p, { how: null, matched: null });
    pasteStep(2);
    return;
  }
  const matching = p.adding ? p.matched : stats(s.lines).words > 0 && p.how === 'match';
  if (p.step === 2 && matching) pasteStep(3);
  else usePasted();
}

function usePasted() {
  const p = s.paste;
  s.pasting = false;
  drawNow();
  if (p.adding) return;
  const [lines] = pastedLines();
  const way = stats(s.lines).words ? p.how : 'replace'; // empty placeholder lines make way
  const at = way === 'add' ? after() : 0;
  remember();
  p.text = '';
  setTapping(false);
  useLines(way === 'match' ? keepMarks(p.matched!) as Line[] : way === 'add' ? s.lines.toSpliced(at, 0, ...lines) : lines, at);
  showPanel('editor');
  drawNow();
  focusTable();
  startTiming(); // pasted words have no times, so that's what's next
}

// ---------------------------------------------------------------- pictures and subtitles

export const addPicture = attempt(async (f?: File) => {
  if (!f) return;
  const { name } = await api(`/api/background?name=${encodeURIComponent(f.name)}`, { body: f });
  s.images.push(name);
  s.background = name;
  changed();
});

export const isSubs = (f: File) => /\.(srt|vtt|lrc)$/i.test(f.name);

export const exportSubs = attempt(async () => {
  const made = await api('/api/subtitles/write', { json: { lines: s.lines.map(({ t, lyric }) => ({ t, lyric })), length: audio.duration || null } });
  const url = URL.createObjectURL(new Blob([made.text], { type: 'application/x-subrip' }));
  Object.assign(document.createElement('a'), { href: url, download: `${s.open!.id}.srt` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast([`Downloaded ${s.open!.id}.srt with ${some(made.captions, 'caption', 'captions')}.`,
    made.untimed && `Left out ${some(made.untimed, 'line with no time', 'lines with no time')}.`,
    made.late && `Left out ${some(made.late, 'line', 'lines')} after the end of the song.`].filter(Boolean).join(' '), { stay: made.untimed + made.late > 0 });
});

export const importSubs = attempt(async (f?: File) => {
  if (!f) return;
  if (!s.open) throw new Error('Open a song first, then import its subtitles.');
  if (f.size > 1024 * 1024) throw new Error('That subtitle file is over 1 MB. Choose a smaller one.');
  const { id } = s.open;
  const { lines } = await api(`/api/subtitles/read?name=${encodeURIComponent(f.name)}`, { body: f }) as { lines: Line[] };
  if (s.open?.id !== id) return;
  const use = () => {
    remember();
    setTapping(false);
    useLines(lines.map(newLine) as Line[]);
    showPanel('editor');
    drawNow();
    focusTable();
    const sung = lines.filter((l) => l.lyric).length;
    const late = audio.duration ? lines.filter((l) => l.lyric && l.t! >= audio.duration).length : 0;
    toast(`Imported ${some(sung, 'line', 'lines')}.${late ? ` ${some(late, 'starts', 'start')} after the end of the song, so check this is the right file.` : ''}`, { stay: late > 0 });
  };
  const { words } = stats(s.lines);
  if (!words) { use(); return; }
  s.replacing = { text: `${f.name} will replace all ${some(words, 'line', 'lines')} of this song, with their chords and sections. You can undo this.`, use };
  draw();
});

