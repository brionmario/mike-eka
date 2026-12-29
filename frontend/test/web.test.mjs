import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { collectSongs } from '@mike-eka/shared/songs.mjs';
import { addSongs } from '../publish.mjs';
import { SINGER_HOURS, names, singersExpireAt, takeTurns } from '@mike-eka/shared/lineup.js';
import { fixLink, issueLink, packSheet, toRequest, youtubeId } from '@mike-eka/shared/requests.js';
import { matches } from '@mike-eka/shared/search.js';
import { activeLine, chordsAt, credit, parseSheet, singingTime } from '@mike-eka/shared/sheet.js';

const ID = 'MikeEka_LK1';

// The GitHub automation can be missing from a copy of the folder. Skip only
// the checks that need it, and only when it really isn't there.
const GITHUB = new URL('../../.github/', import.meta.url);
const noGithub = existsSync(GITHUB) ? false : 'there is no .github folder here';

test('reads a song sheet', () => {
  const { meta, lines } = parseSheet('title: A: B\n---\n# note\n[0:12.5] Verse 1\n  D   Am\nමල් පිපිලා\n\n[0:05]\nG D\n[1:02]\nwords only\n');
  assert.equal(meta.title, 'A: B');
  assert.deepEqual(lines.map((l) => l.t), [5, 12.5, 62]);
  assert.deepEqual(lines[1], { t: 12.5, chords: '  D   Am', lyric: 'මල් පිපිලා', section: 'Verse 1' });
  assert.equal(lines[0].lyric, '');
  assert.deepEqual(chordsAt('  D   Am'), [{ chord: 'D', column: 2 }, { chord: 'Am', column: 6 }]);
  assert.equal(activeLine(lines, 4), -1);
  assert.equal(activeLine(lines, 13), 1);
});

test('a line never takes longer to sing than the time it has', () => {
  const line = { t: 10, lyric: 'හැමෝම එකතු වෙලා කියමු' };
  assert.ok(singingTime(line, 12) <= 2);
  assert.ok(singingTime(line, 60) < 12);
});

test('a line can fill faster or slower, and its sheet remembers', () => {
  const { all, lines } = parseSheet('---\n[0:10 1.4x] Verse\nD\nමල් පිපිලා\n[--:-- 0.5x]\ntwo\n[0:20 99x]\nthree\n[0:30]\nfour\n[0:40 ...x]\nfive\n');
  assert.deepEqual(all.map((l) => [l.t, l.fill, l.section]), [[10, 1.4, 'Verse'], [null, 0.5, ''], [20, 3, ''], [30, undefined, ''], [40, undefined, '']]);
  assert.equal(lines[0].fill, 1.4);
  assert.ok(!('fill' in all[3]));
  const line = { t: 10, lyric: 'හැමෝම එකතු වෙලා කියමු' };
  for (const end of [12, 60]) assert.ok(singingTime({ ...line, fill: 2 }, end) < singingTime(line, end));
  assert.ok(singingTime({ ...line, fill: 0.5 }, 60) > singingTime(line, 60));
  assert.ok(singingTime({ ...line, fill: 0.5 }, 12) <= 2);
});

test('taking turns puts first songs before second songs', () => {
  const q = ['A', 'A', 'B', 'C', 'B'].map((w, n) => ({ n, who: [w] }));
  assert.deepEqual(takeTurns(q).map((e) => e.n), [0, 2, 3, 1, 4]);
  assert.deepEqual(takeTurns(q, { who: ['A'] }).map((e) => e.n), [2, 3, 0, 4, 1]);
  assert.equal(names(['A', 'B', 'C']), 'A, B & C');
});

test('singers are remembered for a while', () => {
  assert.equal(singersExpireAt(1000), 1000 + SINGER_HOURS * 3600000);
});

test('search forgives spelling', () => {
  const song = { title: 'මැණිකේ මගේ හිතේ', titleEn: 'Manike Mage Hithe', artist: 'Yohani' };
  for (const q of ['manike', 'mage hite', 'HITHE yohani', 'මගේ', '  ']) assert.ok(matches(song, q), q);
  assert.ok(!matches(song, 'saradiyel'));
});

test('knows a YouTube video link when it sees one', () => {
  for (const u of [`https://www.youtube.com/watch?v=${ID}&t=3`, `youtu.be/${ID}?si=x`, `https://music.youtube.com/watch?list=a&v=${ID}`, `https://youtube.com/shorts/${ID}`]) assert.equal(youtubeId(u), ID, u);
  for (const u of ['', 'hello', 'https://youtube.com/@MikeEkaLK', `https://evil.example/?u=youtube.com/watch?v=${ID}`, `https://youtu.be/${ID}x`]) assert.equal(youtubeId(u), null, u);
});

test('builds the request link and reads requests back', () => {
  const url = new URL(issueLink('me/songs', { link: `youtu.be/${ID}`, song: ' A & B ', singer: '' }).url);
  assert.equal(url.pathname, '/me/songs/issues/new');
  assert.equal(url.searchParams.get('template'), 'song-request.yml');
  assert.equal(url.searchParams.get('song'), 'A & B');
  for (const key of ['singer', 'cover', 'lyrics', 'chords']) assert.equal(url.searchParams.has(key), false, key);
  const issue = (...labels) => toRequest({ title: 'Song: Kurumitto', html_url: 'x', labels: labels.map((name) => ({ name })) });
  assert.equal(issue('song-request').status, 'Waiting for a maintainer');
  assert.equal(issue('song-request', 'accepted').stage, 1);
  assert.equal(issue('song-request', 'accepted', 'needs-words').stage, 2);
  assert.equal(issue().title, 'Kurumitto');
});

test('a request carries the optional details, and says what was too long', () => {
  const ask = { link: `youtu.be/${ID}`, song: 'A', singer: ' ', cover: 'Me', lyrics: 'මල් පිපිලා\nline two\n', chords: '\n  D   Am\nG' };
  const short = issueLink('me/songs', ask);
  const q = new URL(short.url).searchParams;
  assert.deepEqual(short.paste, []);
  assert.equal(q.has('singer'), false);
  assert.equal(q.get('cover'), 'Me');
  assert.equal(q.get('lyrics'), 'මල් පිපිලා\nline two');
  assert.equal(q.get('chords'), '  D   Am\nG');

  const long = issueLink('me/songs', { ...ask, lyrics: 'මල් පිපිලා\n'.repeat(200) });
  assert.deepEqual(long.paste, ['lyrics']);
  assert.ok(long.url.length <= 6000);
  assert.equal(new URL(long.url).searchParams.get('chords'), '  D   Am\nG');
});

test('the request form has the fields the site and scripts use', { skip: noGithub }, async () => {
  const form = await readFile(new URL('ISSUE_TEMPLATE/song-request.yml', GITHUB), 'utf8');
  for (const id of ['youtube', 'song', 'singer', 'cover', 'lyrics', 'chords']) assert.match(form, new RegExp(`id: ${id}\\n`));
  for (const label of ['YouTube link', 'Song name', 'Original artist', 'Cover artist', 'Lyrics', 'Chords']) assert.match(form, new RegExp(`label: ${label}\\n`));
});

test('turns an accepted request into song files', { skip: noGithub }, async () => {
  const { readForm, songFiles } = await import(new URL('scripts/new-song.mjs', GITHUB));
  const body = `### YouTube link\r\n\r\nhttps://youtu.be/${ID}\r\n\r\n### Song name\r\n\r\nMal Pipila!\r\n\r\n### Original artist\r\n\r\n_No response_`;
  const { id, files } = songFiles(12, readForm(body));
  assert.equal(id, 'mal-pipila-12');
  const info = JSON.parse(files['songs/mal-pipila-12/song.json']);
  assert.equal(info.artist, '');
  assert.equal(info.permission, '');
  assert.deepEqual(parseSheet(files['songs/mal-pipila-12/words.txt']).lines, []);
  assert.equal(songFiles(3, { youtube: `https://youtu.be/${ID}`, song: 'මල් පිපිලා', singer: '' }).id, 'song-3');
  assert.match(songFiles(4, { youtube: `https://youtu.be/${ID}`, song: '../../x $(id)', singer: '' }).id, /^x-id-4$/);
  assert.throws(() => songFiles(5, { youtube: 'nope', song: 'x' }), /YouTube link/);
  assert.throws(() => songFiles(6, readForm('')), /YouTube link/);
});

test('a request’s words and chords go in its song sheet', { skip: noGithub }, async () => {
  const { readForm, songFiles } = await import(new URL('scripts/new-song.mjs', GITHUB));
  const block = (label, text) => `### ${label}\n\n\`\`\`text\n${text}\n\`\`\`\n\n`;
  const body = `### YouTube link\n\nhttps://youtu.be/${ID}\n\n### Song name\n\nමල්\n\n### Original artist\n\nA\n\n### Cover artist\n\nB\n\n`
    + block('Lyrics', 'පළමු පේළිය\nදෙවන පේළිය\n### Song name\nනව පේළිය') + block('Chords', '  C      G\npalamu peliya');
  const form = readForm(body);
  assert.deepEqual([form.song, form.singer, form.cover, form.chords], ['මල්', 'A', 'B', '  C      G\npalamu peliya']);
  const { id, files } = songFiles(7, { ...form, chords: '  C      G\npalamu peliya\nAm\ndewana peliya', lyrics: 'පළමු පේළිය\nදෙවන පේළිය' });
  const info = JSON.parse(files[`songs/${id}/song.json`]);
  assert.deepEqual([info.title, info.artist, info.cover], ['මල්', 'A', 'B']);
  const sheet = parseSheet(files[`songs/${id}/words.txt`]);
  assert.equal(sheet.meta.cover, 'B');
  assert.deepEqual(sheet.all.map((l) => [l.t, l.lyric, !!l.chords.trim()]), [[null, 'පළමු පේළිය', true], [null, 'දෙවන පේළිය', true]]);
});

test('words and times sent from the studio go in the song’s sheet', { skip: noGithub }, async () => {
  const { fixedSheet, readFix } = await import(new URL('scripts/fix-song.mjs', GITHUB));
  const body = (song, sheet) => `### Song\n\n${song}\n\n### Words and times\n\n\`\`\`text\n${sheet}\n\`\`\`\n`;
  const old = 'title: Mine\nartist: Me\n---\n\n[--:--]\n  D   Am\nමල් පිපිලා\n';
  const sheet = 'title: Yours\naudio: x\n---\n[0:12.5 1.4x] Verse 1\n  D   Am\nමල් පිපිලා\n\n[--:--]\nline two\n';

  // Short ones go as they are, longer ones packed, and the longest are pasted.
  const send = async (text) => { const { url, paste } = await fixLink('me/songs', { id: 'my-song', title: 'Mine', sheet: text }); return { q: new URL(url).searchParams, paste, url }; };
  const short = await send(sheet);
  assert.deepEqual([short.q.get('template'), short.q.get('song'), short.q.get('sheet'), short.paste], ['song-fix.yml', 'my-song', sheet, '']);
  const song = Array.from({ length: 60 }, (_, i) => `[0:${i}]\nමල් පිපිලා ${i} සුවඳ දැනේ\n`).join('\n');
  const long = await send(song);
  assert.ok(long.url.length <= 6000);
  assert.deepEqual(readFix(body(long.q.get('song'), long.q.get('sheet'))), { id: 'my-song', sheet: song });
  const noise = randomBytes(9000).toString('base64');
  const longest = await send(noise);
  assert.ok(!longest.q.has('sheet') && longest.paste === noise);

  // Only the lines change, never the header.
  const { text, words, timed } = fixedSheet(old, sheet);
  assert.deepEqual(parseSheet(text).meta, { title: 'Mine', artist: 'Me' });
  assert.deepEqual(parseSheet(text).all.map((l) => [l.t, l.chords, l.lyric, l.section, l.fill]), [[12.5, '  D   Am', 'මල් පිපිලා', 'Verse 1', 1.4], [null, '', 'line two', '', undefined]]);
  assert.deepEqual([words, timed], [2, 1]);
  assert.throws(() => fixedSheet(old, old), /same/);
  assert.throws(() => fixedSheet(old, '[0:01]\n'), /no words/);
  for (const id of ['../x', 'a/b', '.git', '', '$(id)']) assert.throws(() => readFix(body(id, sheet)), /which song/, id);
  assert.throws(() => readFix(body('a', 'packed:!!!')), /damaged/);
  const bomb = await packSheet('a'.repeat(1_000_000));
  assert.throws(() => readFix(body('a', bomb)), /damaged/);
});

test('publishes only songs with a track and permission', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mike-'));
  try {
    const put = async (f, text) => {
      await mkdir(path.dirname(path.join(root, 'songs', f)), { recursive: true });
      await writeFile(path.join(root, 'songs', f), text);
    };
    const words = 'title: Mine\n---\n[0:01]\nhello there\n';
    await put('done/song.json', JSON.stringify({ titleEn: 'Done', permission: 'ours' }));
    await put('done/track.mp3', 'x');
    await put('done/original.mp3', 'x');
    await put('done/words.txt', words);
    await put('draft/song.json', JSON.stringify({ titleEn: 'Draft', permission: ' ' }));
    await put('draft/track.mp3', 'x');
    await put('draft/words.txt', 'title: Draft\n---\n');
    await put('mine/words.txt', words);
    await put('mine/track.mp3', 'x');
    await put('no-track/words.txt', words);
    await put('_template.txt', words);

    const { songs, problems } = await collectSongs(root);
    assert.deepEqual(songs.map((s) => s.id), ['done']);
    assert.equal(problems[0].id, 'draft');
    assert.equal(problems[0].missing.length, 1);

    const out = path.join(root, '_site');
    await addSongs({ root, out, repo: 'me/songs' });
    assert.deepEqual(await readdir(path.join(out, 'tracks')), ['done.mp3']);
    assert.deepEqual(await readdir(path.join(out, 'songs')), ['done.txt']);
    assert.equal(JSON.parse(await readFile(path.join(out, 'songs.json'), 'utf8')).repo, 'me/songs');
    assert.deepEqual((await collectSongs(root, { mine: true })).songs.map((s) => s.id), ['done', 'mine']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('everything in the repository is ready to publish', async () => {
  const { songs } = await collectSongs(fileURLToPath(new URL('../..', import.meta.url)));
  for (const s of songs) assert.ok(s.lines.every((l) => Number.isFinite(l.t)), s.id);
});

test('a cover shows and finds both singers', async (t) => {
  assert.equal(credit({ artist: 'A', cover: 'B' }), 'A · cover by B');
  assert.equal(credit({ artist: 'A' }), 'A');
  assert.equal(credit({ artist: '', cover: 'B' }), 'cover by B');
  assert.equal(credit({}), '');
  const song = { title: 'ගමන', titleEn: '', artist: 'Nuwan', cover: 'සඳ Band' };
  for (const q of ['nuvan', 'සඳ', 'band', 'nuwan band']) assert.ok(matches(song, q), q);
  assert.ok(!matches({ ...song, cover: undefined }, 'undefined'));

  const root = await mkdtemp(path.join(os.tmpdir(), 'mike-eka-'));
  t.after(() => rm(root, { recursive: true }));
  const put = async (id, files) => {
    await mkdir(path.join(root, 'songs', id), { recursive: true });
    for (const [name, text] of Object.entries(files)) await writeFile(path.join(root, 'songs', id, name), text);
  };
  for (const [id, more] of [['one', {}], ['two', { cover: 'සඳ Band' }]]) {
    await put(id, { 'song.json': JSON.stringify({ title: id, artist: 'A', permission: 'ours', ...more }), 'track.mp3': 'x', 'words.txt': '---\n[0:01]\nla\n' });
  }
  await put('mine', { 'words.txt': 'title: mine\nartist: A\ncover: C\n---\n[0:01]\nla\n', 'track.mp3': 'x' });
  await addSongs({ root, out: path.join(root, 'out') });
  const { songs } = JSON.parse(await readFile(path.join(root, 'out/songs.json'), 'utf8'));
  assert.deepEqual(songs.map((x) => [x.artist, 'cover' in x, x.cover]), [['A', false, undefined], ['A', true, 'සඳ Band']]);
  assert.equal((await collectSongs(root, { mine: true })).songs.find((x) => x.id === 'mine').cover, 'C');
});
