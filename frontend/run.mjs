#!/usr/bin/env node
// Runs everything on this computer: the party site, the studio and the converter.
//
//   npm start       build both apps, then run them
//   npm run dev     run them while changing the code
//
// PORT and STUDIO_PORT pick other ports.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { startConverter } from './converter.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.MIKE_EKA_ROOT || path.resolve(HERE, '..');
const next = path.join(HERE, 'node_modules/next/dist/bin/next');
const dev = process.argv.includes('--dev');
const port = Number(process.env.PORT) || 4173;
const studioPort = Number(process.env.STUDIO_PORT) || 4174;
const site = `http://localhost:${port}`;
const studio = `http://localhost:${studioPort}`;

for (const p of [port, studioPort]) {
  const free = await new Promise((resolve) => {
    const s = createServer().once('error', () => resolve(false)).listen(p, '127.0.0.1', () => s.close(() => resolve(true)));
  });
  if (!free) {
    console.error(`Something is already running on port ${p}. Stop it, or pick another with ${p === port ? 'PORT' : 'STUDIO_PORT'}.`);
    process.exit(1);
  }
}

const env = { ...process.env, NEXT_TELEMETRY_DISABLED: '1', MIKE_EKA_ROOT: ROOT, STUDIO_URL: studio };
delete env.MIKE_EKA_PUBLISH;
const running = [];
const run = (app, args, extra = {}) => {
  const child = spawn(process.execPath, [next, ...args], { cwd: path.join(HERE, 'apps', app), env: { ...env, ...extra, PORT: '' }, stdio: ['ignore', dev ? 'inherit' : 'pipe', 'inherit'] });
  let said = '';
  child.stdout?.on('data', (x) => { said += x; });
  child.done = new Promise((resolve) => { child.on('exit', (code) => resolve({ code, said })); });
  running.push(child);
  return child;
};

let converter = { stop() {} };
let stopping = false;
const stop = (code = 0) => {
  if (stopping) return;
  stopping = true;
  converter.stop();
  for (const c of running) c.kill();
  process.exit(code);
};
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

if (!dev) {
  console.log('Getting the party site and the studio ready…');
  for (const { code, said } of await Promise.all(['web', 'studio'].map((app) => run(app, ['build']).done))) {
    if (code) {
      console.error(said);
      stop(1);
    }
  }
  running.length = 0;
}

converter = await startConverter({ root: ROOT, dashboard: site });
const how = dev ? 'dev' : 'start';
const apps = [
  run('web', [how, '-H', '127.0.0.1', '-p', String(port)]),
  run('studio', [how, '-H', '127.0.0.1', '-p', String(studioPort)], { CONVERTER_URL: converter.url }),
];
for (const app of apps) app.done.then(({ code, said }) => { if (!stopping) { console.error(said); stop(code || 1); } });

const up = async (url) => {
  for (let i = 0; i < 150; i++) {
    if (await fetch(url).then((r) => r.status < 500, () => false)) return;
    await new Promise((r) => { setTimeout(r, 200); });
  }
};
await Promise.all([up(site), up(studio)]);
console.log(`\nParty:  ${site}\nStudio: ${studio}\nCtrl+C to stop.`);
if (converter.problem === 'setup') console.log('The studio isn’t set up on this Mac yet. Run ./backend/setup.sh once, then start this again.');
else if (converter.problem) console.log('The converter didn’t start. The message above says why.');
