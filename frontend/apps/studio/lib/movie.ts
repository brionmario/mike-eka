// Exporting a movie: the window for it, and the song's latest one.
import { changed, save } from './editor';
import { poll } from './library';
import { audio } from './player';
import { api, draw, s, type Job, type Look } from './state';

export const busy = (j?: Job) => j?.state === 'waiting' || j?.state === 'running';

const jobs = () => s.jobs.filter((j) => j.kind === 'video' && j.song === s.open?.id);
export const latest = (): Job | undefined => jobs().at(-1);

export const isShort = (j: Job) => !!j.output?.endsWith('-preview.mp4');
// The same name is used each time, so the job's id keeps an old one from being shown.
export const movieUrl = (j: Job) => `/api/video?name=${encodeURIComponent(j.output!)}&v=${j.id}`;
export const frameUrl = (look: Look) => `/api/frame?${new URLSearchParams({ id: s.open!.id, v: s.movie.version, look, ...(look === 'stage' && { background: s.background }) })}`;

// Toasts are behind the window, so it says what went wrong itself.
const trying = <A extends unknown[]>(fn: (...args: A) => Promise<void>) => async (...args: A) => {
  s.movie.problem = '';
  try {
    await fn(...args);
  } catch (e) {
    s.movie.problem = (e as Error).message;
  }
  draw();
};

export async function openMovie() {
  if (!(await save())) return; // the picture is of the song as it's saved
  audio.pause();
  s.movie.version = s.open!.version;
  Object.assign(s.movie, { open: true, problem: '', past: latest()?.state === 'failed' ? latest()!.id : '' });
  draw();
}

export function closeMovie() {
  s.movie.open = false;
  draw();
}

// A finished movie doesn't have what was just chosen, so the picture comes back.
export function choose(change: () => void) {
  change();
  s.movie.past = latest()?.id || '';
  s.movie.problem = '';
  draw();
}

export const chooseBackground = (name: string) => choose(() => { s.background = name; changed(); });

export const chooseLook = (look: Look) => choose(() => { s.look = look; changed(); });

export const addPicture = trying(async (f?: File) => {
  if (!f) return;
  const { name } = await api(`/api/background?name=${encodeURIComponent(f.name)}`, { body: f });
  s.images.push(name);
  chooseBackground(name);
});

export const exportMovie = trying(async () => {
  if (s.movie.sending) return;
  s.movie.sending = true;
  draw();
  try {
    if (!(await save())) throw new Error('Your changes to this song couldn’t be saved, so there’s no movie yet. Close this to see why.');
    for (const j of jobs()) if (!busy(j)) await api('/api/jobs/dismiss', { json: { id: j.id } });
    await api('/api/video', { json: { id: s.open!.id, preview: s.movie.short, upNext: s.upNext } });
    s.movie.past = '';
    await poll();
  } finally {
    s.movie.sending = false;
  }
});

export const cancelMovie = trying(async (j: Job) => {
  await api('/api/jobs/dismiss', { json: { id: j.id } });
  await poll();
});
