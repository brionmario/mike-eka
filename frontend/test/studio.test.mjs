import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { collectSongs } from '@mike-eka/shared/songs.mjs';
import { parseSheet } from '@mike-eka/shared/sheet.js';
import { keepChords, sounds } from '../apps/studio/lib/match.js';
import { checked, formatTime, keepMarks, newLine, outOfOrder, readBoth, readTime, readWords, sheetBody, sortText, stats, titlesOn, toCheck, writeSheet } from '../apps/studio/lib/words.js';

const ROOT = new URL('../../', import.meta.url);

test('a song with untimed lines is published asking for help', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mike-'));
  try {
    await mkdir(path.join(root, 'songs/a'), { recursive: true });
    await writeFile(path.join(root, 'songs/a/song.json'), '{"title":"A","permission":"ours"}');
    await writeFile(path.join(root, 'songs/a/track.mp3'), 'x');
    await writeFile(path.join(root, 'songs/a/words.txt'), '---\n\n---\n[0:01]\none\n[--:--]\ntwo\n');
    const { songs, problems } = await collectSongs(root);
    assert.deepEqual(problems, []);
    assert.equal(songs[0].needs, 'timing');
    assert.deepEqual(songs[0].sheet.map((l) => [l.t, l.lyric]), [[1, 'one'], [null, 'two']]);
    await writeFile(path.join(root, 'songs/a/words.txt'), '---\n[0:01] Intro\nD  G\n');
    assert.equal((await collectSongs(root)).songs[0].needs, 'words');
    await writeFile(path.join(root, 'songs/a/words.txt'), '---\n[--:--] Intro\nD  G\n[0:02]\none\n');
    const [done] = (await collectSongs(root)).songs;
    assert.deepEqual(['needs' in done, 'sheet' in done], [false, false]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('untimed lines stay untimed, and in place, when saved and reopened', () => {
  const lines = [newLine({ t: 5, lyric: 'one' }), newLine({ lyric: 'දෙක', chords: '  D  Am' }), newLine({ t: 59.999, lyric: 'three' })];
  const text = writeSheet('', { title: 'x' }, lines);
  assert.match(text, /\[--:--\]\n {2}D {2}Am\nදෙක/);
  assert.match(text, /\[1:00\.0\]/);
  const back = parseSheet(text);
  assert.deepEqual(back.all.map((l) => l.t), [5, null, 60]);
  assert.deepEqual(back.lines.map((l) => l.lyric), ['one', 'three']);
  assert.deepEqual(stats(back.all), { words: 3, timed: 2 });
});

test('every sheet here opens and saves without losing anything', async () => {
  const dir = new URL('songs/', ROOT);
  for (const name of (await readdir(dir)).filter((f) => f.endsWith('.txt'))) {
    const old = await readFile(new URL(name, dir), 'utf8');
    const before = parseSheet(old);
    const text = writeSheet(old, {}, before.all);
    assert.deepEqual(parseSheet(text), before, name);
    for (const line of old.split('\n').filter((l) => l.startsWith('#'))) assert.ok(text.includes(line.trim()), `${name}: ${line}`);
  }
});

test('words can’t turn into something else when saved', () => {
  const nasty = ['# not a comment', '[0:10] not a time', '<img src=x onerror=alert(1)>', 'title: no'];
  const text = writeSheet('title: old\nsinger-key: G\n---\n', { title: 'a\n---\n[0:01] b' }, nasty.map((lyric, t) => newLine({ t, lyric })));
  const { meta, all } = parseSheet(text);
  assert.equal(meta.title, 'a --- [0:01] b');
  assert.equal(meta['singer-key'], 'G');
  assert.deepEqual(all.map((l) => l.lyric), ['not a comment', '0:10] not a time', nasty[2], nasty[3]]);
});

test('reads pasted words, chords, headings and times', () => {
  const got = readWords('[Verse 1]\r\n  D   Am\r\nමල් පිපිලා\n\nChorus:\nhello there\nG D\n');
  assert.deepEqual(got, [
    { t: null, section: 'Verse 1', chords: '  D   Am', lyric: 'මල් පිපිලා' },
    { t: null, section: 'Chorus', chords: '', lyric: 'hello there' },
    { t: null, section: '', chords: 'G D', lyric: '' }]);
  assert.deepEqual(readWords('[00:12.50] one\n[00:14.00]\n').map((l) => [l.t, l.lyric]), [[12.5, 'one']]);
});

test('times', () => {
  assert.deepEqual([0, 9.6, 59.97, 12.25, 125, null].map(formatTime), ['0:00.0', '0:09.6', '0:59.97', '0:12.25', '2:05.0', '--:--']);
  assert.deepEqual(['1:05.5', '65', '', '--:--', 'soon', '1:2:3'].map(readTime), [65.5, 65, null, null, undefined, undefined]);
  const lines = [5, null, 3].map((t) => newLine({ t }));
  assert.deepEqual(lines.map((_, i) => outOfOrder(lines, i)), [false, false, true]);
});

test('imported subtitles keep their Sinhala, breaks and untimed lines when saved', () => {
  const lines = [
    { t: 1.25, lyric: 'ශ්\u200dරී ලංකා' }, { t: 4, lyric: '' }, { t: null, lyric: 'විද්\u200dයාව' }, { t: 12.34, lyric: '<b>x</b>' },
  ];
  const { all } = parseSheet(writeSheet('title: a\n---\n', {}, lines.map(newLine)));
  assert.deepEqual(all.map(({ t, lyric }) => ({ t, lyric })), lines);
});

// Made-up words, in the shapes people copy from the web.
const CHORDS = `Intro
Bb
-
Adim
-
C#m7
F
-
-
-
Gm
-
Chorus
Bb         Eb
Gamana yanawa api
F    Bb/D
nuwara balanna
Inter
Dm
-
Verse 2
Gm      F7
Kurullo sadu karana
Bb   A   F7
Verse 1
Eb
sihina dakinawa`;

test('a chord sheet copied from the web', () => {
  const got = readWords(CHORDS);
  assert.deepEqual(got.map((l) => [l.section, l.chords, l.lyric]), [
    ['Intro', 'Bb - Adim - C#m7 F - -', ''],
    ['', 'F Gm -', ''], // starts by saying which chord is still held
    ['Chorus', 'Bb         Eb', 'Gamana yanawa api'],
    ['', 'F    Bb/D', 'nuwara balanna'],
    ['Inter', 'Dm -', ''],
    ['Verse 2', 'Gm      F7', 'Kurullo sadu karana'],
    ['', 'Bb   A   F7', ''], // ends the verse, and isn't part of the next one
    ['Verse 1', 'Eb', 'sihina dakinawa']]);
  assert.ok(got.every((l) => l.t === null));
  // Saved and opened again, it's the same.
  const { all } = parseSheet(writeSheet('title: a\n---\n', {}, got));
  assert.deepEqual(all, got);
});

test('chord columns stay put', () => {
  assert.equal(readWords('A\tD\nwords here')[0].chords, 'A       D');
  assert.equal(readWords('\u00a0 B♭\u00a0–\u00a0F♯m\nwords here')[0].chords, '  Bb - F#m');
  assert.deepEqual(readWords('  D   A\n  one two').map((l) => [l.chords, l.lyric]), [['D   A', 'one two']]);
  assert.deepEqual(readWords('-\nword').map((l) => [l.chords, l.lyric]), [['', 'word']]);
});

test('section names', () => {
  for (const [line, name] of [['Intro', 'Intro'], ['verse 2:', 'verse 2'], ['[Chorus]', 'Chorus'], ['(Inter)', 'Inter'], ['Interlude 1', 'Interlude 1'],
    ['කෝරස්', 'කෝරස්'], ['ඉන්ට්\u200dරෝ', 'ඉන්ට්\u200dරෝ'], ['පදය 2', 'පදය 2'], ['Chorus (x2)', 'Chorus (x2)']]) {
    assert.deepEqual(readWords(`${line}\nword`).map((l) => [l.section, l.lyric]), [[name, 'word']], line);
  }
  for (const line of ['පද කියනවා', 'solo flight tonight', 'පදය', 'Bridge over water']) assert.equal(readWords(line)[0].lyric, line);
});

test('the title on top is left out only when it’s clear', () => {
  const kinds = (text) => sortText(text, 'Gamana Yanawaa').map((x) => x.kind).join(' ');
  assert.equal(kinds('ගමන යනවා\nGamana Yanawa\nගමන යනවා අපි\nනුවර'), 'skip skip words words');
  assert.equal(kinds('Gamana Yanawa\n\nනුවර බලන්න\nකුරුල්ලෝ'), 'skip words words');
  assert.equal(kinds('ගමන යනවා\nනුවර බලන්න\nකුරුල්ලෝ'), 'words words words');
  assert.equal(kinds('නුවර බලන්න\nකුරුල්ලෝ\nගමන යනවා'), 'words words words');
  // Both scripts, one under the other, is a title even when the song has none yet.
  const top = 'ගමන යනවා\nGamana Yanawa\n';
  assert.deepEqual(titlesOn(sortText(`${top}නුවර බලන්න`)), ['ගමන යනවා', 'Gamana Yanawa']);
  assert.deepEqual(titlesOn(sortText(`${top}නුවර බලන්න\nnuwara balanna`)), []);
  assert.deepEqual(titlesOn(sortText('නුවර බලන්න\nකුරුල්ලෝ')), []);
});

test('Sinhala and English letters sound alike', () => {
  const heard = (s) => sounds(s).map((x) => x.c).join('');
  for (const [si, en] of [['සඳ', 'sanda'], ['ගඟ', 'ganga'], ['නදිය', 'nadiya'], ['මම', 'mama'], ['අම්බ', 'amba'], ['කථාව', 'kathawa'], ['ශ්\u200dරී', 'shri'], ['මල්ල', 'malla'], ['ෆෝන්', 'phon']]) {
    assert.equal(heard(si), heard(en), si);
  }
});

test('chords move over the same words in Sinhala', () => {
  const sheet = readWords(CHORDS).map((l, i) => ({ ...l, t: i }));
  const sinhala = readWords('ගමන යනවා අපි නුවර බලන්න\nකුරුල්ලෝ සාදු කරන\nසිහින දකිනවා');
  const over = (l) => [...l.chords.matchAll(/\S+/g)].map((m) => [m[0], l.lyric.slice(m.index).split(' ')[0]]);
  const got = keepChords(sheet, sinhala);
  const sung = got.filter((l) => l.lyric);
  assert.deepEqual(sung.map((l) => l.lyric), sinhala.map((l) => l.lyric));
  assert.ok(got.every((l) => l.sure));
  assert.deepEqual(over(sung[0]), [['Bb', 'ගමන'], ['Eb', 'වා'], ['F', 'නුවර'], ['Bb/D', 'ර']]);
  assert.deepEqual(sung.map((l) => [l.t, l.section]), [[2, 'Chorus'], [5, 'Verse 2'], [7, 'Verse 1']]);
  assert.deepEqual(got.filter((l) => !l.lyric).map((l) => l.chords), sheet.filter((l) => !l.lyric).map((l) => l.chords));
  // The other way round: Sinhala first, already timed, then the chord sheet.
  const timed = sinhala.map((l, i) => ({ ...l, t: 10 * i }));
  assert.deepEqual(keepChords(readWords(CHORDS), timed).filter((l) => l.lyric).map((l) => l.t), [0, 10, 20]);
});

test('matching says what it isn’t sure of, and gives up on another song', () => {
  const sheet = readWords('C\nGamana yanawa api\nD\nnuwara balanna\nE\nsihina dakinawa');
  const got = keepChords(sheet, readWords('ගමන යනවා අපි\nසිහින දකිනවා'));
  assert.deepEqual(got.map((l) => [l.lyric, l.sure]), [['ගමන යනවා අපි', true], ['nuwara balanna', false], ['සිහින දකිනවා', true]]);
  assert.equal(keepChords(sheet, readWords('පොළොව තෙමී\nවැස්ස එනකොට ළමයි\nකඩේට දුවති')), null);
  assert.equal(keepChords([], []), null);
  // One line of the sheet as two in Sinhala.
  const two = keepChords(readWords('C      G      D\nGamana yanawa nuwara balanna'), readWords('ගමන යනවා\nනුවර බලන්න'));
  assert.deepEqual(two.map((l) => l.chords.trim().split(/\s+/).length), [2, 1]);
});

test('words and chords pasted with a new song, in either box', () => {
  const words = readWords('ගමන යනවා අපි නුවර බලන්න\nකුරුල්ලෝ සාදු කරන\nසිහින දකිනවා');
  const sheet = readWords(CHORDS);
  const both = readBoth(words, sheet);
  assert.ok(both.matched && !both.problem);
  assert.deepEqual(both.lines.filter((l) => l.lyric).map((l) => l.lyric), words.map((l) => l.lyric));
  assert.deepEqual(readBoth(sheet, words), both); // swapped
  assert.deepEqual(readBoth(words, []).lines, words);
  for (const [a, b] of [[sheet, []], [[], sheet]]) assert.deepEqual(readBoth(a, b), { lines: sheet, matched: false, problem: '' });
  assert.deepEqual(readBoth([], []).lines, []);
  const other = readBoth(readWords('පොළොව තෙමී\nවැස්ස එනකොට ළමයි\nකඩේට දුවති'), sheet);
  assert.equal(other.lines.length, 3);
  assert.match(other.problem, /don’t match/);
});

test('a line to check stays marked in the sheet until it’s checked', () => {
  const { lines } = readBoth(readWords('ගමන යනවා අපි\nසිහින දකිනවා'), readWords('C\nGamana yanawa api\nD\nnuwara balanna\nE\nsihina dakinawa'));
  const body = sheetBody(keepMarks(lines));
  assert.doesNotMatch(body, /^---/m);
  const { all } = parseSheet(`title: a\n---\n${body}`);
  assert.deepEqual(all.map(toCheck), [false, true, false]);
  assert.ok(all.every((l) => l.t === null));
  checked(all[1]);
  assert.ok(!('notes' in all[1]));
});

test('a cover names both singers, and other sheets don’t change', () => {
  const save = (old, meta) => writeSheet(old, meta, parseSheet(old).all);
  const old = 'title: a\nartist: A\naudio: ../audio/a.mp3\nbackground: dusk\n---\n\n[0:01.0]\nගමන\n';
  assert.equal(save(old, { title: 'a', artist: 'A', cover: '', background: 'dusk' }), old);
  assert.equal(save(old, { artist: 'A', cover: ' ' }), old);
  const both = save(old, { artist: 'නුවන් Silva', cover: 'The Band: සඳ' });
  assert.match(both, /^artist: නුවන් Silva\ncover: The Band: සඳ\naudio:/m);
  assert.equal(parseSheet(both).meta.artist, 'නුවන් Silva');
  assert.equal(parseSheet(both).meta.cover, 'The Band: සඳ');
  assert.equal(save(both, { artist: 'A', cover: '' }), old);
  // A line break can't start another header, or end the header early.
  const nasty = parseSheet(save(old, { cover: 'X\naudio: evil.mp3\r\n---\n[0:09]\nno' }));
  assert.equal(nasty.meta.audio, '../audio/a.mp3');
  assert.equal(nasty.all.length, 1);
  assert.equal(parseSheet(save('---\n[0:01]\na\n', { title: 'a', cover: 'C' })).meta.cover, 'C');
});
