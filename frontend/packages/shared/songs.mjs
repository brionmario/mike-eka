// Finds the songs. Only for Node: the local party site and publish.mjs.
//
// A song is published when it has all three:
//   tracks/<id>.json   title, artist, permission to publish, and
//                                cover if someone else sings it
//   tracks/<id>.mp3    the karaoke track
//   songs/<id>.txt               the words, with timing
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { parseSheet } from './sheet.js';
import { youtubeId } from './requests.js';

const read = (file) => readFile(file, 'utf8').catch(() => null);
const list = (dir) => readdir(dir).catch(() => []);

export async function collectSongs(root, { mine = false } = {}) {
  const songs = [];
  const problems = [];
  const tracks = path.join(root, 'tracks');
  const published = (await list(tracks)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();

  for (const id of published) {
    const missing = [];
    let info = {};
    try {
      info = JSON.parse(await read(path.join(tracks, `${id}.json`)));
    } catch {
      missing.push('its .json file is not valid JSON');
    }
    const audio = path.join(tracks, `${id}.mp3`);
    const sheet = parseSheet((await read(path.join(root, 'songs', `${id}.txt`))) || '');
    if (!info.title && !info.titleEn) missing.push('a title');
    if (!String(info.permission || '').trim()) missing.push('"permission": who said this song can be published');
    if (!existsSync(audio)) missing.push(`the track (tracks/${id}.mp3)`);
    const untimed = sheet.all.filter((l) => l.t === null && l.lyric).length;
    if (!sheet.lines.some((l) => l.lyric)) missing.push(`words with [m:ss] times (songs/${id}.txt)`);
    else if (untimed) missing.push(`times for ${untimed} more ${untimed === 1 ? 'line' : 'lines'} (songs/${id}.txt)`);
    if (missing.length) {
      problems.push({ id, missing });
      continue;
    }
    songs.push({ ...describe(id, info), lines: sheet.lines.map(sung), audio: `tracks/${id}.mp3`, file: audio });
  }

  if (mine) {
    const finished = songs.map((s) => s.id);
    for (const name of (await list(path.join(root, 'songs'))).sort()) {
      const id = name.replace(/\.txt$/, '');
      if (!name.endsWith('.txt') || /^[_.]/.test(name) || finished.includes(id)) continue;
      const { meta, lines } = parseSheet((await read(path.join(root, 'songs', name))) || '');
      const own = meta.audio && path.join(root, 'audio', path.basename(meta.audio));
      // A track waiting to be published can be tried out once it has words.
      const waiting = lines.some((l) => l.lyric) && path.join(tracks, `${id}.mp3`);
      const file = [own, waiting].find((f) => f && existsSync(f));
      if (!file) continue;
      songs.push({
        ...describe(id, { titleEn: meta.title || id, artist: meta.artist, cover: meta.cover }),
        lines: lines.map(sung),
        audio: `tracks/${id}${path.extname(file)}`,
        file,
      });
    }
  }
  return { songs, problems };
}

const sung = ({ t, chords, lyric, section, then }) => ({ t, chords, lyric, section, then });

function describe(id, info) {
  return {
    id,
    title: info.title || info.titleEn,
    titleEn: info.title ? info.titleEn || '' : '',
    artist: info.artist || '',
    ...(info.cover ? { cover: String(info.cover) } : {}),
    tags: Array.isArray(info.tags) ? info.tags : [],
    youtube: youtubeId(info.youtube) || '',
  };
}
