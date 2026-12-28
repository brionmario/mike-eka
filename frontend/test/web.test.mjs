import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { collectSongs } from '@mike-eka/shared/songs.mjs';
import { addSongs } from '../publish.mjs';
import { SINGER_HOURS, names, singersExpireAt, startingPick, takeTurns } from '@mike-eka/shared/lineup.js';
import { issueLink, toRequest, youtubeId } from '@mike-eka/shared/requests.js';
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

test('taking turns puts first songs before second songs', () => {
  const q = ['A', 'A', 'B', 'C', 'B'].map((w, n) => ({ n, who: [w] }));
  assert.deepEqual(takeTurns(q).map((e) => e.n), [0, 2, 3, 1, 4]);
  assert.deepEqual(takeTurns(q, { who: ['A'] }).map((e) => e.n), [2, 3, 0, 4, 1]);
  assert.equal(names(['A', 'B', 'C']), 'A, B & C');
});

test('a song is for everyone until there are singers to choose from', () => {
  assert.deepEqual(startingPick([]), ['Everyone']);
  assert.deepEqual(startingPick(['Nuwan']), []);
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
  const info = JSON.parse(files['tracks/mal-pipila-12.json']);
  assert.equal(info.artist, '');
  assert.equal(info.permission, '');
  assert.deepEqual(parseSheet(files['songs/mal-pipila-12.txt']).lines, []);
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
  const info = JSON.parse(files[`tracks/${id}.json`]);
  assert.deepEqual([info.title, info.artist, info.cover], ['මල්', 'A', 'B']);
  const sheet = parseSheet(files[`songs/${id}.txt`]);
  assert.equal(sheet.meta.cover, 'B');
  assert.deepEqual(sheet.all.map((l) => [l.t, l.lyric, !!l.chords.trim()]), [[null, 'පළමු පේළිය', true], [null, 'දෙවන පේළිය', true]]);
});

test('publishes finished songs only', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mike-'));
  try {
    for (const d of ['tracks', 'songs', 'audio']) await mkdir(path.join(root, d), { recursive: true });
    const put = (f, text) => writeFile(path.join(root, f), text);
    const words = 'title: Mine\naudio: ../audio/mine.mp3\n---\n[0:01]\nhello there\n';
    await put('tracks/done.json', JSON.stringify({ titleEn: 'Done', permission: 'ours' }));
    await put('tracks/done.mp3', 'x');
    await put('songs/done.txt', words);
    await put('tracks/draft.json', JSON.stringify({ titleEn: 'Draft', permission: ' ' }));
    await put('tracks/draft.mp3', 'x');
    await put('songs/draft.txt', 'title: Draft\n---\n');
    await put('songs/mine.txt', words);
    await put('songs/_template.txt', words);
    await put('audio/mine.mp3', 'x');

    const { songs, problems } = await collectSongs(root);
    assert.deepEqual(songs.map((s) => s.id), ['done']);
    assert.equal(problems[0].id, 'draft');
    assert.equal(problems[0].missing.length, 2);

    const out = path.join(root, '_site');
    await addSongs({ root, out, repo: 'me/songs' });
    assert.deepEqual(await readdir(path.join(out, 'tracks')), ['done.mp3']);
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
  await mkdir(path.join(root, 'songs'));
  await mkdir(path.join(root, 'audio'));
  await mkdir(path.join(root, 'tracks'), { recursive: true });
  for (const [id, more] of [['one', {}], ['two', { cover: 'සඳ Band' }]]) {
    await writeFile(path.join(root, 'tracks', `${id}.json`), JSON.stringify({ title: id, artist: 'A', permission: 'ours', ...more }));
    await writeFile(path.join(root, 'tracks', `${id}.mp3`), 'x');
    await writeFile(path.join(root, 'songs', `${id}.txt`), '---\n[0:01]\nla\n');
  }
  await writeFile(path.join(root, 'songs/mine.txt'), 'title: mine\nartist: A\ncover: C\naudio: ../audio/m.mp3\n---\n[0:01]\nla\n');
  await writeFile(path.join(root, 'audio/m.mp3'), 'x');
  await addSongs({ root, out: path.join(root, 'out') });
  const { songs } = JSON.parse(await readFile(path.join(root, 'out/songs.json'), 'utf8'));
  assert.deepEqual(songs.map((x) => [x.artist, 'cover' in x, x.cover]), [['A', false, undefined], ['A', true, 'සඳ Band']]);
  assert.equal((await collectSongs(root, { mine: true })).songs.find((x) => x.id === 'mine').cover, 'C');
});
