// The party: who's singing, the playlist, and what's on the screen.
import { EVERYONE, singersExpireAt, takeTurns } from '@mike-eka/shared/lineup.js';
import { matches } from '@mike-eka/shared/search.js';
import { openRequests } from '@mike-eka/shared/requests.js';
import { createStore } from '@mike-eka/shared/store.ts';
import type { HeadColour } from '@/components/bits';

export type Line = { t: number; chords: string; lyric: string; section: string; fill?: number; then?: { chords: string; lyric: string; section: string } };
export type Song = { id: string; title: string; titleEn: string; artist: string; cover?: string; tags: string[]; youtube: string; lines: Line[]; audio: string; needs?: 'words' | 'timing'; sheet?: SheetLine[] };
export type SheetLine = { t: number | null; chords: string; lyric: string; section: string };
export type Entry = { n: number; song: string; who: string[] };
export type Request = { title: string; url: string; stage: number; status: string };
export type Sent = { song: string; url: string; paste: { key: string; text: string }[] };

export const WAIT = 15; // seconds to walk up and take the mic
export const PACES = 10; // auto-scroll speeds
const COLOURS: HeadColour[] = ['lagoon', 'grape', 'turmeric'];
const SAVED = 'mike-eka-party';

export const newAsk = (sent: Sent | null = null) => ({ link: '', song: '', singer: '', cover: '', lyrics: '', chords: '', sent });

const { state: s, draw, drawNow, useStore } = createStore({
  repo: '', songs: [] as Song[], loaded: false, loadError: false,
  singers: [] as string[], singersUntil: 0, singerName: '', lineup: false,
  queue: [] as Entry[], cur: null as Entry | null, prev: null as string[] | null, n: 1, turns: true, chords: true,
  scrolling: false, pace: 4, // the words page moving by itself
  screen: 'party' as 'party' | 'next', panel: null as null | 'book' | 'line', view: 'songs' as 'songs' | 'ask',
  q: '', filter: 'all', open: null as string | null, picked: [] as string[], newName: '',
  left: WAIT, held: false, note: '', playing: false,
  ask: newAsk(), requests: [] as Request[],
  clearing: false,
});
export { s, draw, drawNow, useStore };

// Made in start(), so nothing here needs a browser while the page is built.
export let audio: HTMLAudioElement;

export const song = (id: string) => s.songs.find((x) => x.id === id)!;
export const colour = (who: string[]): HeadColour => (who[0] === EVERYONE ? 'coconut' : COLOURS[Math.max(0, s.singers.indexOf(who[0])) % COLOURS.length]);
// Where the words of a song can be fixed or timed: the studio.
export const fixUrl = (id: string) => `${(process.env.STUDIO_URL || '').replace(/\/$/, '')}/#${encodeURIComponent(id)}`;
export const staging = () => s.screen === 'party' && !!s.cur;

// ---------------------------------------------------------------- remembering

export function save() {
  const { singers, singersUntil, queue, cur, n, turns, chords, pace } = s;
  try {
    localStorage.setItem(SAVED, JSON.stringify({ singers, singersUntil, queue, cur, n, turns, chords, pace }));
  } catch { /* private window: the party just isn't remembered */ }
}

function restore() {
  let old;
  try {
    old = JSON.parse(localStorage.getItem(SAVED) || 'null');
  } catch { /* ignore */ }
  if (!old || !Array.isArray(old.queue) || !Array.isArray(old.singers)) return;
  // A song that was playing when the page closed goes back to the front.
  const queue = [old.cur, ...old.queue].filter((e) => e && Array.isArray(e.who) && song(e.song));
  Object.assign(s, { singers: old.singers, queue, n: old.n || queue.length + 1, turns: old.turns !== false, chords: old.chords !== false, pace: old.pace >= 1 && old.pace <= PACES ? Math.round(old.pace) : 4 });
  // Names saved before they had a time limit get a full one from now.
  s.singersUntil = old.singersUntil || singersExpireAt();
  forgetOldSingers();
  save();
}

// ---------------------------------------------------------------- singers

export function setSingers(singers: string[]) {
  s.singers = singers;
  s.singersUntil = singersExpireAt();
  s.picked = s.picked.filter((p) => p === EVERYONE || singers.includes(p));
  if (!s.picked.length) s.picked = [EVERYONE];
  save();
}

function forgetOldSingers() {
  if (s.singers.length && Date.now() >= s.singersUntil) setSingers([]);
}

// Adds a name unless it's already there. Gives back the name as it's listed.
export function addSinger(typed: string) {
  const name = typed.trim().replace(/\s+/g, ' ');
  if (!name) return null;
  const same = [...s.singers, EVERYONE].find((n) => n.toLowerCase() === name.toLowerCase());
  if (!same) setSingers([...s.singers, name]);
  return same || name;
}

export function openLineup() {
  forgetOldSingers();
  s.lineup = true;
  draw();
}

export function closeLineup() {
  s.lineup = false;
  draw();
}

// ---------------------------------------------------------------- choosing songs

export function openSong(id: string | null) {
  forgetOldSingers();
  Object.assign(s, { open: id, picked: [EVERYONE], newName: '' });
}

// A song is always for someone: with nobody else chosen, it's for everyone.
export function pick(name: string) {
  if (name === EVERYONE) s.picked = [EVERYONE];
  else if (s.picked.includes(name)) {
    s.picked = s.picked.filter((p) => p !== name);
    if (!s.picked.length) s.picked = [EVERYONE];
  } else s.picked = [...s.picked.filter((p) => p !== EVERYONE), name];
  draw();
}

// The name typed while choosing who sings joins the line-up, and is chosen.
export function commitName() {
  const name = addSinger(s.newName);
  if (!name) return;
  s.newName = '';
  if (name === EVERYONE) s.picked = [EVERYONE];
  else if (!s.picked.includes(name)) s.picked = [...s.picked.filter((p) => p !== EVERYONE), name];
}

export function addToPlaylist(id: string, who: string[]) {
  const queue = [...s.queue, { n: s.n, song: id, who }];
  s.n += 1;
  s.queue = s.turns ? takeTurns(queue, s.cur) : queue;
  Object.assign(s, { open: null, picked: [], newName: '', left: WAIT });
  save();
  draw();
}

export function surprise() {
  if (!s.songs.length) return;
  const waiting = s.queue.map((e) => e.song);
  const fresh = s.songs.filter((x) => !waiting.includes(x.id));
  const from = fresh.length ? fresh : s.songs;
  addToPlaylist(from[Math.floor(Math.random() * from.length)].id, [EVERYONE]);
}

// ---------------------------------------------------------------- the playlist

export function moveUp(i: number) {
  const queue = [...s.queue];
  [queue[i - 1], queue[i]] = [queue[i], queue[i - 1]];
  Object.assign(s, { queue, turns: false });
  save();
  draw();
}

export function remove(entry: Entry) {
  s.queue = s.queue.filter((x) => x !== entry);
  save();
  draw();
}

export function switchTurns() {
  s.turns = !s.turns;
  if (s.turns) s.queue = takeTurns(s.queue, s.cur);
  save();
  draw();
}

export function newParty() {
  if (s.clearing) Object.assign(s, { singers: [], queue: [], clearing: false, open: null, picked: [] });
  else s.clearing = true;
  save();
  draw();
}

// ---------------------------------------------------------------- singing

export function passTheMic(prev: string[] | null) {
  audio.pause();
  Object.assign(s, { screen: 'next', prev, cur: null, panel: null, left: WAIT, held: false, note: '', lineup: false });
  if (s.queue[0]) load(s.queue[0]); // fetch the track while they walk up
  save();
  draw();
}

const failed = () => !!audio.error || audio.networkState === HTMLMediaElement.NETWORK_NO_SOURCE;

export function load(entry: Entry) {
  const src = new URL(song(entry.song).audio, document.baseURI).href;
  if (audio.src !== src) audio.src = src;
  else if (!failed()) return;
  audio.load();
}

export function begin() {
  if (!s.queue.length) return;
  const [cur, ...queue] = s.queue;
  Object.assign(s, { cur, queue, screen: 'party', panel: null, view: 'songs', open: null, note: '' });
  load(cur);
  if (audio.currentTime) audio.currentTime = 0;
  play();
  save();
  draw();
}

export function play() {
  s.note = '';
  draw();
  audio.play().catch((e: Error) => {
    if (e.name === 'AbortError') return;
    if (e.name !== 'NotAllowedError') { didNotLoad(); return; }
    s.note = 'Press play when you’re ready.';
    draw();
  });
}

function didNotLoad() {
  if (!s.cur) return;
  audio.pause(); // so the button offers "Play" again
  s.note = 'This song didn’t load. Check the internet, then press play, or go to the next singer.';
  draw();
}

export function togglePlay() {
  if (!audio.paused) { audio.pause(); return; }
  if (failed()) audio.load();
  play();
}

// Stops just short of the end, so dragging there doesn't pass the mic at once.
export function seek(t: number) {
  if (audio.duration) audio.currentTime = Math.max(0, Math.min(t, audio.duration - 1));
}

export function singLater() {
  const [first, second, ...rest] = s.queue;
  Object.assign(s, { queue: [second, first, ...rest], left: WAIT, held: false });
  load(s.queue[0]);
  save();
  draw();
}

// Safari only lets a page start sound later if a tap started it once before.
export function unlockSound() {
  if (audio.src) audio.play().then(() => { if (!s.cur) { audio.pause(); audio.currentTime = 0; } }).catch(() => {});
}

// ---------------------------------------------------------------- finding the way back

// Home is the songbook and the playlist. A song that's on goes back to the front.
export function goHome() {
  audio?.pause();
  Object.assign(s, {
    queue: s.cur ? [s.cur, ...s.queue] : s.queue, cur: null, prev: null, screen: 'party', panel: null, view: 'songs',
    q: '', filter: 'all', open: null, lineup: false, left: WAIT, held: false, note: '',
  });
  save();
  draw();
}

// The browser's Back button works too: leaving home adds one step to its history,
// and coming home by any other way takes that step off again.
type Place = 'ask' | 'sing' | null;
const place = (): Place => (s.cur || s.screen === 'next' ? 'sing' : s.view === 'ask' ? 'ask' : null);
const stepped = (): Place => history.state?.place || null;
let leaving = false;

export function keepHistory() {
  if (leaving || !s.loaded) return;
  const now = place();
  if (now && !stepped()) history.pushState({ place: now }, '');
  else if (now && now !== stepped()) history.replaceState({ place: now }, '');
  else if (!now && stepped()) { leaving = true; history.back(); }
}

function onHistory() {
  if (leaving) {
    leaving = false;
    keepHistory();
    return;
  }
  const to = stepped();
  if (to === place()) return;
  if (!to) {
    // What's open on top closes first, and the song goes on.
    if (s.lineup) closeLineup();
    else if (staging() && s.panel) closePanel();
    else goHome();
  } else if (to === 'ask') openAsk();
  else if (s.queue.length) passTheMic(null);
  else keepHistory();
}

export function togglePanel(panel: 'book' | 'line') {
  s.panel = s.panel === panel ? null : panel;
  s.view = 'songs';
  draw();
}

export function closePanel() {
  Object.assign(s, { panel: null, ...(s.cur && { view: 'songs' }) });
  draw();
}

// ---------------------------------------------------------------- requests

export function openAsk() {
  s.view = 'ask';
  s.ask.sent = null;
  if (!s.ask.song && s.q.trim() && !s.songs.some((x) => matches(x, s.q))) s.ask.song = s.q.trim();
  draw();
  if (s.repo) {
    openRequests(s.repo).then((list: Request[]) => { s.requests = list; draw(); }, () => { /* offline, or GitHub is busy: keep what's there */ });
  }
}

export function closeAsk() {
  Object.assign(s, { view: 'songs', q: '' });
  draw();
}

// ---------------------------------------------------------------- starting up

let lock: WakeLockSentinel | null = null;
export async function keepAwake() {
  if (!('wakeLock' in navigator) || lock || !s.cur || document.hidden) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch { /* low battery: the screen may dim */ }
}

export function fullScreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function onKey(e: KeyboardEvent) {
  const at = e.target as HTMLElement;
  if (s.lineup || e.ctrlKey || e.metaKey || e.altKey || at.closest('input:not([type=range]), textarea')) return;
  if (e.key === 'f') fullScreen();
  else if (e.key === 'Escape' && s.panel) closePanel();
  else if (e.key === ' ' && !at.closest('button, a')) {
    e.preventDefault();
    if (staging()) togglePlay();
    else if (s.screen === 'next') begin();
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && staging()) {
    e.preventDefault();
    seek(audio.currentTime + (e.key === 'ArrowLeft' ? -5 : 5));
  } else if (e.key === 'n' && staging()) passTheMic(s.cur!.who);
}

let started = false;
export async function start() {
  if (started) return;
  started = true;
  audio = new Audio();
  audio.preload = 'auto';
  audio.addEventListener('ended', () => { if (s.cur) passTheMic(s.cur.who); });
  audio.addEventListener('error', didNotLoad);
  for (const type of ['play', 'pause']) audio.addEventListener(type, () => { s.playing = !audio.paused; draw(); });
  document.addEventListener('keydown', onKey);
  addEventListener('popstate', onHistory);
  document.addEventListener('visibilitychange', keepAwake);
  try {
    const res = await fetch('songs.json');
    if (!res.ok) throw new Error(String(res.status));
    Object.assign(s, await res.json());
    restore();
  } catch {
    s.loadError = true;
  }
  s.loaded = true;
  // A link to one song (?song=its-id) opens it, ready to choose who sings.
  const link = new URLSearchParams(location.search);
  if (link.has('request')) { // from the public studio
    history.replaceState(null, '', location.pathname);
    openAsk();
  }
  const asked = link.get('song');
  if (asked) {
    if (song(asked)) openSong(asked);
    history.replaceState(null, '', location.pathname);
  }
  drawNow();
  const top = s.open && document.querySelector<HTMLElement>('.song.open .song-top');
  if (top) {
    top.focus({ preventScroll: true });
    top.parentElement!.scrollIntoView({ block: 'nearest' });
  }
}
