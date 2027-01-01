import { createStore } from '@mike-eka/shared/store.ts';
import { PUBLIC, answer } from './published';

export type Line = { t: number | null; chords: string; lyric: string; section: string; fill?: number; notes?: string[]; sure?: boolean; heard?: string };
export type Row = { id: string; title: string; artist: string; cover: string; track: boolean; words: number; timed: number };
export type Job = {
  id: string; kind: 'convert' | 'video' | 'timing'; title: string; song?: string; state: 'waiting' | 'running' | 'done' | 'failed';
  progress: number; phase?: string; error?: string; details?: string; problem?: string; output?: string;
  times?: { lyric: string; t: number | null }[]; every?: boolean; // what auto timing found
};
export type Open = { id: string; text: string; version: string; track: boolean; original: boolean; voice?: boolean };
export type Item = { kind: string; text: string; t: number | null; gap?: boolean; starts?: string; wrote?: { n: number; text: string } }; // `gap`: a blank line above. `starts`: the section it starts. `wrote`: see writeOut in words.js
export type List = { name?: string; text?: string; title?: string; touched?: boolean; asked?: boolean; items: Item[] };
export type Toast = { text: string; action?: string; go?: () => void };
export type Panel = 'library' | 'editor' | 'details';
// How a movie looks. The converter draws them: see LOOKS in renderer.py.
export const LOOKS = { stage: ['Stage', 'Like the party screen'], 'big-words': ['Big words', 'Words flow up the side'], sunny: ['Sunny', 'Bright, for daytime'] } as const;
export type Look = keyof typeof LOOKS;
export const lookOf = (name = ''): Look => { const look = name.trim().toLowerCase(); return look in LOOKS ? look as Look : 'stage'; };
export type How = 'update' | 'match' | 'replace' | 'add';

export const newAdd = () => ({ from: 'file' as 'file' | 'link', link: '', title: '', artist: '', cover: '', keep: false, best: false, words: '', chords: '' });

const store = createStore({
  dashboard: '', repo: '', songs: [] as Row[], jobs: [] as Job[], presets: {} as Record<string, string[]>, images: [] as string[],
  q: '', panel: 'library' as Panel, shown: false,
  // The open song
  open: null as Open | null, lines: [] as Line[], sel: 0, reveal: 0, title: '', artist: '', cover: '', background: 'mike-eka.png', look: 'stage' as Look,
  dirty: false, past: [] as { lines: Line[]; sel: number }[], tapping: false, folded: false, timeNext: null as string | null,
  drag: null as { i: number; y: number; still: boolean } | null, // a line, and where it would land
  deleting: false, // asking about deleting the open song
  autoTiming: false, // asking which lines to time
  // The player and timeline
  which: 'karaoke' as 'karaoke' | 'original', rate: 1, playing: false, duration: 0, peaks: null as Float32Array | null, zoom: 1, width: 0,
  upNext: true,
  // Export a movie. `past` is a job whose result is no longer what's chosen.
  movie: { open: false, version: '', short: false, sending: false, past: '', problem: '' },
  // Add a song
  add: newAdd(), adding: false, forSong: null as string | null, file: null as File | null, wantedFile: '', problem: '', sending: false,
  draft: { lists: [] as List[], lines: [] as Line[], matched: false, problem: '', said: '', any: false, titles: [] as string[] },
  // Paste words
  pasting: false, paste: { step: 1, text: '', lists: [] as List[], matched: null as Line[] | null, update: null as { lines: Line[]; kept: number; added: number; gone: number } | null, adding: false, how: null as How | null, said: '', mine: false, one: false },
  // Everything else
  toast: null as Toast | null, replacing: null as { text: string; use: () => void } | null, help: false,
  fix: null as { url: string; paste: string } | null, // changes on their way to GitHub
  newer: false, over: false,
  moved: '', chosen: '',
});

export const { state: s, draw, drawNow, useStore } = store;
export const some = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export const focusTable = () => document.getElementById('table')?.focus({ preventScroll: true });

let hide: ReturnType<typeof setTimeout>;
export function toast(text = '', { action, go, stay = false }: { action?: string; go?: () => void; stay?: boolean } = {}) {
  clearTimeout(hide);
  s.toast = text ? { text, action, go } : null;
  if (text && !stay) hide = setTimeout(toast, 6000);
  draw();
}
// An Undo in the toast is for the last change only, so the next one takes it away.
export const dropUndo = () => { if (s.toast?.action === 'Undo') toast(); };

export async function api(path: string, { json, body }: { json?: unknown; body?: BodyInit } = {}) {
  if (PUBLIC) return answer(path, json) as Promise<any>;
  let res: Response;
  try {
    res = await fetch(path, json || body ? { method: 'POST', body: body || JSON.stringify(json) } : undefined);
  } catch {
    throw new Error('The studio isn’t answering. Start it again from the terminal, then try once more.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

export const attempt = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => async (...args: A): Promise<R | undefined> => {
  try {
    return await fn(...args);
  } catch (e) {
    toast((e as Error).message, { stay: true });
    return undefined;
  }
};

export function showPanel(name: Panel) {
  s.panel = name;
  draw();
}
