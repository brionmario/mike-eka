// Finds the songs. Only for Node: the local party site and publish.mjs.
//
// Each song has a folder, songs/<id>/. It's published when it has all three:
//   song.json    title, artist, permission to publish, and
//                cover if someone else sings it
//   track.mp3    the karaoke track
//   words.txt    the words, with timing
//
// Your own songs are there too. With no song.json they stay on this computer.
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
  const inside = (id, file) => path.join(root, 'songs', id, file);
  const ids = (await list(path.join(root, 'songs'))).filter((id) => !/^[_.]/.test(id)).sort();
  const published = ids.filter((id) => existsSync(inside(id, 'song.json')));

  for (const id of published) {
    const missing = [];
    let info = {};
    try {
      info = JSON.parse(await read(inside(id, 'song.json')));
    } catch {
      missing.push('its song.json is not valid JSON');
    }
    const audio = inside(id, 'track.mp3');
    const sheet = parseSheet((await read(inside(id, 'words.txt'))) || '');
    if (!info.title && !info.titleEn) missing.push('a title');
    if (!String(info.permission || '').trim()) missing.push('"permission": who said this song can be published');
    if (!existsSync(audio)) missing.push(`the track (songs/${id}/track.mp3)`);
    const untimed = sheet.all.filter((l) => l.t === null && l.lyric).length;
    if (!sheet.lines.some((l) => l.lyric)) missing.push(`words with [m:ss] times (songs/${id}/words.txt)`);
    else if (untimed) missing.push(`times for ${untimed} more ${untimed === 1 ? 'line' : 'lines'} (songs/${id}/words.txt)`);
    if (missing.length) {
      problems.push({ id, missing });
      continue;
    }
    songs.push({ ...describe(id, info), lines: sheet.lines.map(sung), audio: `tracks/${id}.mp3`, file: audio });
  }

  if (mine) {
    const finished = songs.map((s) => s.id);
    for (const id of ids) {
      const file = inside(id, 'track.mp3');
      const words = !finished.includes(id) && existsSync(file) && await read(inside(id, 'words.txt'));
      if (!words) continue;
      const { meta, lines } = parseSheet(words);
      // One waiting to be published can be tried out once it has words.
      if (published.includes(id) && !lines.some((l) => l.lyric)) continue;
      songs.push({
        ...describe(id, { titleEn: meta.title || id, artist: meta.artist, cover: meta.cover }),
        lines: lines.map(sung),
        audio: `tracks/${id}.mp3`,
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
