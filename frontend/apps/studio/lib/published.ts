// On the public site there's no converter, only files. This answers the few
// things the studio asks it for: the songs come from the site, and what's saved
// stays in this browser.
import { parseSheet } from '@mike-eka/shared/sheet.js';
import { stats } from './words.js';

export const PUBLIC = process.env.PUBLIC === '1';
const SITE = process.env.SITE_BASE || '';
export const REQUEST = `${SITE}/?request`;

const key = (id: string) => `mike-eka-studio:${id}`;
const mine = (id: string) => { try { return localStorage.getItem(key(id)); } catch { return null; } };
export const hasDraft = (id: string) => mine(id) !== null;
export const dropDraft = (id: string) => localStorage.removeItem(key(id));

export const trackUrl = (id: string, which: string) => (PUBLIC ? `${SITE}/tracks/${encodeURIComponent(id)}.mp3`
  : `/api/track?id=${encodeURIComponent(id)}&which=${which}`);

async function file(path: string) {
  const res = await fetch(`${SITE}/${path}`).catch(() => null);
  if (!res) throw new Error('That didn’t load. Check the internet, then try again.');
  if (!res.ok) throw new Error('That song isn’t here any more.');
  return res;
}
const words = async (id: string) => (await file(`songs/${encodeURIComponent(id)}.txt`)).text();

export async function answer(path: string, json?: unknown) {
  const { pathname, searchParams } = new URL(path, 'http://x');
  if (pathname === '/api/jobs') return { jobs: [] };
  if (pathname === '/api/state') {
    type Words = { t: number | null; chords: string; lyric: string }[];
    const { repo, songs } = await (await file('songs.json')).json() as { repo: string; songs: { id: string; title: string; artist: string; cover?: string; lines: Words; sheet?: Words }[] };
    return {
      dashboard: `${SITE}/`,
      repo,
      songs: songs.map(({ id, title, artist, cover = '', lines, sheet }) => {
        const draft = mine(id);
        const { meta, all } = draft === null ? { meta: {}, all: [] } : parseSheet(draft) as unknown as { meta: Record<string, string>; all: never[] };
        return { id, title, artist, cover, track: true, ...meta, ...stats(draft === null ? sheet || lines : all) };
      }),
    };
  }
  if (pathname === '/api/song' && json) {
    const { id, text } = json as { id: string; text: string };
    try {
      localStorage.setItem(key(id), text);
    } catch {
      throw new Error('This browser won’t keep your changes. Use More, then Download the song sheet.');
    }
    return { version: '' };
  }
  if (pathname === '/api/song') {
    const id = searchParams.get('id')!;
    return { id, text: mine(id) ?? await words(id), version: '', track: true, original: false };
  }
  throw new Error('That only works in the studio on your own computer.');
}
