// The list of songs, the converter's jobs, and which song is open.
import { save, openSong, setTapping, startTiming, trackReady } from './editor';
import { movieUrl, openMovie } from './movie';
import { audio } from './player';
import { PUBLIC } from './published';
import { takeTimes } from './timing';
import { api, attempt, draw, drawNow, focusTable, s, showPanel, toast, type Job } from './state';

export async function refresh() {
  Object.assign(s, await api('/api/state'));
  draw();
}

export const goTo = (id: string) => {
  showPanel('editor');
  location.hash = encodeURIComponent(id);
};

let timer: ReturnType<typeof setTimeout>;
export async function poll() {
  clearTimeout(timer);
  const before = new Map(s.jobs.map((j) => [j.id, j.state]));
  try {
    s.jobs = (await api('/api/jobs')).jobs;
  } catch (e) {
    toast((e as Error).message, { stay: true });
    timer = setTimeout(poll, 3000);
    return;
  }
  for (const j of s.jobs) {
    const news = j.state !== before.get(j.id);
    if (j.kind === 'convert' && j.state === 'done') {
      // It's in the list as a song now, so the job has nothing left to say.
      await api('/api/jobs/dismiss', { json: { id: j.id } }).catch(() => {});
      s.jobs = s.jobs.filter((x) => x !== j);
      await refresh().catch(() => {});
      const row = s.songs.find((x) => x.id === j.song);
      const wordy = !!row && row.words > 0 && row.timed < row.words;
      if (s.open?.id === j.song) await trackReady().catch((e) => toast(e.message, { stay: true }));
      else toast(wordy ? `${j.title} is ready for its timing.` : `${j.title} is ready for its words.`, { action: wordy ? 'Time it' : 'Open it', stay: true, go: () => { s.timeNext = wordy ? j.song! : null; goTo(j.song!); } });
    } else if (j.kind === 'timing' && j.state === 'done') {
      if (s.open?.id === j.song) await takeTimes();
      else if (news) toast(`${j.title} has its times.`, { action: 'Open it', stay: true, go: () => goTo(j.song!) });
    } else if (j.kind === 'timing' && j.state === 'failed') {
      await api('/api/jobs/dismiss', { json: { id: j.id } }).catch(() => {});
      s.jobs = s.jobs.filter((x) => x !== j);
      toast(`${j.title}: ${j.error}`, { stay: true });
    } else if (j.kind === 'video' && s.movie.open && s.open?.id === j.song) continue; // its window says so
    else if (news && j.state === 'failed') toast(`${j.title}: ${j.error}`);
    else if (news && j.state === 'done') {
      const here = s.open?.id === j.song;
      toast(`The movie of ${j.title} is ready.`, { action: 'Watch', stay: true, go: () => { if (here && s.open?.id === j.song) openMovie(); else window.open(movieUrl(j), '_blank'); } });
    }
  }
  draw();
  if (s.jobs.some((j) => j.state === 'waiting' || j.state === 'running')) timer = setTimeout(poll, 600);
}

export const retry = attempt(async (j: Job) => {
  await api('/api/jobs/retry', { json: { id: j.id } });
  await poll();
});
export const dismiss = attempt(async (j: Job) => {
  await api('/api/jobs/dismiss', { json: { id: j.id } });
  await poll();
  if (j.kind === 'convert' && j.song && j.state !== 'done') toast(`The words of ${j.title} are still in your songs.`);
});

// Its folder goes to the Trash. Changes that weren't saved go too.
export const deleteSong = attempt(async () => {
  const { id } = s.open!;
  const title = s.title.trim() || id;
  s.deleting = false;
  audio.pause();
  setTapping(false);
  toast();
  await api('/api/song/delete', { json: { id } });
  if (s.open?.id === id) {
    s.dirty = false;
    history.replaceState(null, '', location.pathname);
    await show();
    showPanel('library');
  }
  await refresh();
  toast(`${title} is in the Trash.`);
});

// Opens the same song again as the site has it, without what was changed.
export const reopen = attempt(async () => {
  await openSong(s.open!.id);
  await refresh();
  setTapping(false);
  s.reveal += 1;
  draw();
});

// The address says what's open: #my-song, or nothing.
export async function show() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (s.open ? id === s.open.id : !id && s.shown) return;
  if (s.dirty && !(await save())) {
    history.replaceState(null, '', `#${encodeURIComponent(s.open!.id)}`);
    return;
  }
  audio.pause();
  Object.assign(s, { open: null, dirty: false, past: [], lines: [], title: '', artist: '', cover: '' });
  try {
    if (id) await openSong(id);
  } catch (e) {
    toast((e as Error).message, { stay: true });
    history.replaceState(null, '', location.pathname);
  }
  s.shown = true;
  s.reveal += 1;
  setTapping(false);
  drawNow();
  if (!s.open) return;
  const timing = s.timeNext === (s.open as { id: string }).id;
  s.timeNext = null;
  if (s.jobs.some((j) => j.kind === 'timing' && j.state === 'done' && j.song === s.open!.id)) await takeTimes();
  else if (timing) startTiming();
  else if (PUBLIC && s.lines.some((l) => l.t === null && l.lyric.trim())) {
    focusTable();
    toast('This song needs help with its timing. Play it, and tap as each line starts.', { action: 'Start', stay: true, go: startTiming });
  }
  else if (s.lines.length) focusTable();
  else document.getElementById('paste')?.focus({ preventScroll: true });
}
