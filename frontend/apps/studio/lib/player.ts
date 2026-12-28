// The sound, and where it is on the timeline.
import { api, clamp, draw, s, toast } from './state';

export let audio: HTMLAudioElement;
let trackOf = '';

export const EDGE = 8; // room at both ends, so the first and last markers can be held
export const PEAKS = 100; // per second, enough to zoom into
export const inner = () => s.width * s.zoom - EDGE * 2;
export const xOf = (t: number) => EDGE + (t / (audio?.duration || 1)) * inner();
const space = () => document.getElementById('space')!.getBoundingClientRect();
export const timeAt = (clientX: number) => clamp((clientX - space().left - EDGE) / inner(), 0, 1) * (audio.duration || 0);

export function startPlayer() {
  audio = new Audio();
  audio.preload = 'auto';
  for (const type of ['play', 'pause', 'seeked', 'timeupdate', 'loadedmetadata', 'emptied']) {
    audio.addEventListener(type, () => {
      Object.assign(s, { playing: !audio.paused, duration: audio.duration || 0 });
      draw();
    });
  }
}

export function play() {
  audio.play().catch((e: Error) => { if (e.name !== 'AbortError') toast('The track didn’t play. Reload the page and try again.'); });
}
export function togglePlay() {
  if (!s.open?.track) return;
  if (audio.paused) play();
  else audio.pause();
}
export function seek(t: number) {
  audio.currentTime = clamp(t, 0, audio.duration || 0);
}
export function setRate(rate: number) {
  s.rate = rate;
  audio.defaultPlaybackRate = audio.playbackRate = rate;
  draw();
}

export function loadTrack() {
  const { id, track } = s.open!;
  if (!track) {
    trackOf = '';
    audio.removeAttribute('src');
    audio.load();
    return;
  }
  const same = trackOf === id;
  const at = same ? audio.currentTime : 0;
  const playing = same && !audio.paused;
  trackOf = id;
  audio.src = `/api/track?id=${encodeURIComponent(id)}&which=${s.which}`;
  audio.currentTime = at;
  audio.defaultPlaybackRate = audio.playbackRate = s.rate;
  if (playing) play();
  if (!s.peaks) loadPeaks(id);
}

async function loadPeaks(id: string) {
  try {
    const buf = await (await fetch(`/api/track?id=${encodeURIComponent(id)}`)).arrayBuffer();
    const sound = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(buf);
    if (s.open?.id !== id) return;
    const raw = sound.getChannelData(0);
    const step = sound.sampleRate / PEAKS;
    s.peaks = Float32Array.from({ length: Math.floor(raw.length / step) }, (_, i) => {
      let top = 0;
      for (let j = Math.floor(i * step); j < (i + 1) * step; j += 4) top = Math.max(top, Math.abs(raw[j]));
      return top;
    });
  } catch { /* the song still plays, there's just no picture of it */ }
  draw();
}

// ---------------------------------------------------------------- video

export async function requestVideo(preview: boolean) {
  await api('/api/video', { json: { id: s.open!.id, preview, upNext: s.upNext } });
}
