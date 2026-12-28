#!/usr/bin/env node
// Builds the public party site into _site/: plain files, for GitHub Pages.
//
//   npm run publish:site     build it
//   npm run check:songs      only fail if a song waiting to be published is unfinished
//
// GITHUB_REPOSITORY (owner/name) sets where requests go and the address it's
// served from. BASE_PATH overrides the address: use BASE_PATH=/ for a custom domain.
import { spawnSync } from 'node:child_process';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectSongs } from './packages/shared/songs.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

export function basePath({ BASE_PATH, GITHUB_REPOSITORY = '' } = process.env) {
  if (BASE_PATH !== undefined) return BASE_PATH.replace(/\/+$/, '');
  const name = GITHUB_REPOSITORY.split('/')[1] || '';
  return !name || name.toLowerCase().endsWith('.github.io') ? '' : `/${name}`;
}

export async function addSongs({ root, out, repo = '' }) {
  const { songs, problems } = await collectSongs(root);
  await mkdir(path.join(out, 'tracks'), { recursive: true });
  for (const s of songs) await cp(s.file, path.join(out, s.audio));
  await writeFile(path.join(out, 'songs.json'), JSON.stringify({ repo, songs: songs.map(({ file, ...s }) => s) }));
  await writeFile(path.join(out, '.nojekyll'), '');
  return { songs, problems };
}

export async function publish({ root = ROOT, out = path.join(ROOT, '_site'), repo = process.env.GITHUB_REPOSITORY || '' } = {}) {
  const web = path.join(HERE, 'apps/web');
  const built = spawnSync(process.execPath, [path.join(HERE, 'node_modules/next/dist/bin/next'), 'build'], {
    cwd: web, stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, MIKE_EKA_PUBLISH: '1', SITE_BASE: basePath(), STUDIO_URL: '', NEXT_TELEMETRY_DISABLED: '1' },
  });
  if (built.status) throw new Error('The site didn’t build. The message above says why.');
  await rm(out, { recursive: true, force: true });
  await cp(path.join(web, 'out'), out, { recursive: true });
  return addSongs({ root, out, repo });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check');
  const { songs, problems } = check ? await collectSongs(ROOT) : await publish();
  console.log(`${songs.length} ${songs.length === 1 ? 'song' : 'songs'} in the songbook.`);
  for (const p of problems) console.log(`Left out ${p.id}. It still needs:\n${p.missing.map((m) => `  - ${m}`).join('\n')}`);
  if (check && problems.length) process.exit(1);
}
