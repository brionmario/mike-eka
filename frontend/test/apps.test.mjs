// Builds and runs the real apps, so this one takes a few seconds.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startConverter } from '../converter.mjs';
import { basePath, publish } from '../publish.mjs';

const HERE = fileURLToPath(new URL('..', import.meta.url));
let root;
before(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'mike-apps-'));
});
const putSong = async (id, files) => {
  await mkdir(path.join(root, 'songs', id), { recursive: true });
  for (const [name, text] of Object.entries(files)) await writeFile(path.join(root, 'songs', id, name), text);
};
after(() => rm(root, { recursive: true, force: true }));

// Asks with any Host, which fetch won't.
const ask = (url, headers = {}, method = 'GET', body = '') => new Promise((resolve, reject) => {
  const r = request(url, { headers, method }, (res) => {
    let text = '';
    res.setEncoding('utf8').on('data', (x) => { text += x; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
  }).on('error', reject);
  if (body) r.write(body);
  r.end();
});
const freePort = () => new Promise((resolve) => { const x = createServer().listen(0, '127.0.0.1', () => { const { port } = x.address(); x.close(() => resolve(port)); }); });

async function run(t, app, env) {
  const port = await freePort();
  const next = path.join(HERE, 'node_modules/next/dist/bin/next');
  const child = spawn(process.execPath, [next, 'dev', '-H', '127.0.0.1', '-p', String(port)], { cwd: path.join(HERE, 'apps', app), env: { ...process.env, ...env, MIKE_EKA_TEST: '1', NEXT_TELEMETRY_DISABLED: '1' }, stdio: 'ignore' });
  const gone = new Promise((resolve) => { child.on('exit', resolve); });
  t.after(() => { child.kill(); return gone; });
  const at = `http://localhost:${port}`;
  for (let i = 0; i < 100; i++) {
    if (await ask(at).then((r) => r.status < 500, () => false)) return at;
    await new Promise((r) => { setTimeout(r, 200); });
  }
  throw new Error(`${app} didn't start`);
}

test('the published site has both apps, no converter, and nothing of yours', async () => {
  const out = path.join(root, 'site');
  await putSong('mine', { 'words.txt': 'title: Not for everyone\n---\n[0:01]\nhello\n', 'track.mp3': 'x', 'original.mp3': 'x' });
  await publish({ root, out, repo: 'me/songs' });
  const files = (await readdir(out, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
  assert.ok(files.length > 10);
  for (const f of files.filter((x) => /\.(html|js|css|json|txt)$/.test(x.name))) {
    assert.doesNotMatch(await readFile(path.join(f.parentPath, f.name), 'utf8'), /localhost:\d|127\.0\.0\.1|8777|CONVERTER_URL|demucs|Not for everyone/, f.name);
  }
  assert.match(await readFile(path.join(out, 'studio/index.html'), 'utf8'), /Request a song/);
  assert.match(await readFile(path.join(out, 'index.html'), 'utf8'), /href="[^"]*\/studio\/"/);
  for (const d of ['songs', 'tracks']) assert.deepEqual(await readdir(path.join(out, d)), []);
  assert.deepEqual(JSON.parse(await readFile(path.join(out, 'songs.json'), 'utf8')), { repo: 'me/songs', songs: [] });
});

test('publishing builds apart from the apps running here', () => {
  for (const app of ['web', 'studio']) {
    const config = path.join(HERE, 'apps', app, 'next.config.ts');
    const code = `const c = (await import(${JSON.stringify(pathToFileURL(config).href)})).default; console.log(c.distDir, c.output)`;
    const look = (env) => spawnSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', code], { env: { ...process.env, ...env }, encoding: 'utf8' }).stdout.trim();
    assert.equal(look({ MIKE_EKA_PUBLISH: '' }), '.local undefined');
    assert.equal(look({ MIKE_EKA_PUBLISH: '1' }), 'out export');
  }
});

test('knows its address on GitHub Pages', () => {
  assert.equal(basePath({}), '');
  assert.equal(basePath({ GITHUB_REPOSITORY: 'me/mike-eka' }), '/mike-eka');
  assert.equal(basePath({ GITHUB_REPOSITORY: 'me/me.github.io' }), '');
  assert.equal(basePath({ GITHUB_REPOSITORY: 'me/mike-eka', BASE_PATH: '/' }), '');
});

test('running it here adds the button and new songs without a restart', async (t) => {
  const at = await run(t, 'web', { MIKE_EKA_ROOT: root, STUDIO_URL: 'http://localhost:4174' });
  assert.match((await ask(at)).text, />Studio</);
  await putSong('new', { 'words.txt': 'title: New\n---\n[0:01]\nhello\n', 'track.mp3': 'sound', 'original.mp3': 'x' });
  const list = await ask(`${at}/songs.json`);
  assert.equal(list.headers['cache-control'], 'no-store');
  const song = JSON.parse(list.text).songs.find((x) => x.id === 'new');
  assert.equal(song.file, undefined);
  assert.equal((await ask(`${at}/${song.audio}`)).text, 'sound');
  const part = await ask(`${at}/${song.audio}`, { Range: 'bytes=1-3' });
  assert.deepEqual([part.status, part.text, part.headers['content-range']], [206, 'oun', 'bytes 1-3/5']);
  for (const p of ['..%2fsongs%2fnew%2fwords.txt', 'original.mp3', 'new%2foriginal.mp3']) assert.equal((await ask(`${at}/tracks/${p}`)).status, 404, p);
  for (const p of ['songs.json', song.audio]) assert.equal((await ask(`${at}/${p}`, { Host: 'evil.example' })).status, 403, p);
});

test('only the studio page can reach the converter', async (t) => {
  const got = [];
  const converter = createServer((req, res) => {
    let body = '';
    req.on('data', (x) => { body += x; }).on('end', () => { got.push([req.method, req.url, req.headers.origin, body]); res.writeHead(200, { 'Content-Type': 'application/json' }).end('{"ok":true}'); });
  });
  await new Promise((resolve) => { converter.listen(0, '127.0.0.1', resolve); });
  t.after(() => converter.close());
  const to = `http://127.0.0.1:${converter.address().port}`;
  const at = await run(t, 'studio', { CONVERTER_URL: to });
  const host = new URL(at).host;
  const save = (headers) => ask(`${at}/api/song?a=%20b%2Bc`, { 'Content-Length': 2, ...headers }, 'POST', 'hi').then((r) => r.status);
  for (const headers of [{}, { Origin: 'null' }, { Origin: 'https://evil.example' }, { Origin: 'http://localhost:4173' },
    { Host: 'evil.example', Origin: 'http://evil.example' }, { Origin: at, 'Sec-Fetch-Site': 'cross-site' }]) assert.equal(await save(headers), 403, JSON.stringify(headers));
  assert.equal((await ask(`${at}/api/state`, { Host: 'evil.example' })).status, 403);
  assert.equal((await ask(`${at}/api/state`, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.deepEqual(got, []);
  assert.equal(await save({ Origin: `http://${host}`, 'Sec-Fetch-Site': 'same-origin' }), 200);
  // Next may write a space as "+". The converter reads both, and a real plus stays one.
  assert.deepEqual(got.map(([method, url, origin, body]) => [method, new URL(url, to).pathname, new URL(url, to).searchParams.get('a'), origin, body]), [['POST', '/api/song', ' b+c', to, 'hi']]);
  assert.match((await ask(at)).headers['content-security-policy'], /default-src 'self'/);
});

test('says so when the studio isn’t set up', async () => {
  assert.equal((await startConverter({ root, dashboard: 'http://localhost', python: '/no/such/python' })).problem, 'setup');
});
