'use client';

import { useEffect, type MouseEvent } from 'react';
import icon from '@mike-eka/shared/assets/icon.svg';
import { bringBackTyped, chooseFile, importSubs, isSubs, keepTyped, openAdd, readDraft } from '@/lib/adding';
import { changeFill, focusCell, nudge, save, sendFix, setTapping, shift, singable, step, tap, undo } from '@/lib/editor';
import { poll, refresh, show } from '@/lib/library';
import { seek, startPlayer, togglePlay } from '@/lib/player';
import { sectionAt, sectionsOf } from '@/lib/sections.js';
import { PUBLIC, REQUEST, hasDraft } from '@/lib/published';
import { attempt, draw, drawNow, focusTable, s, showPanel, toast, useStore, type Panel } from '@/lib/state';
import { AddSong } from './AddSong';
import { Dialog, press } from './bits';
import { Details } from './Details';
import { Editor } from './Editor';
import { SendFix } from './SendFix';
import { Library, doing } from './Library';
import { PasteWords } from './PasteWords';
import { Timeline, zoomTo } from './Timeline';

const KEYS = [
  ['Space', 'Play or pause'], ['T', 'Tap to time, on or off'], ['Enter', 'While tapping: this line starts now'],
  ['⌫', 'While tapping: undo the last change'], ['↑ ↓', 'Choose a line'], ['← →', 'Move the chosen line 0.1 s. Hold ⇧ for 1 s'],
  ['[ ]', 'Fill the highlight slower or faster. While tapping, that’s the line you just tapped'],
  ['⌥↑ ⌥↓', 'Move the whole section up or down'],
  ['Enter', 'Edit the chosen line’s words, then go to the next row'], ['Esc', 'Leave a box, or stop tapping'],
  ['Home', 'Back to the start'], ['+ − 0', 'Zoom in, zoom out, whole song'], ['N', PUBLIC ? 'Request a song' : 'Add a song'], ['/', 'Search songs'],
  ['⌘S', 'Save'], ['⌘Z', 'Undo'], ['?', 'This list'],
];
const PANELS: [Panel, string][] = [['library', 'Songs'], ['editor', 'Words'], ['details', 'Preview']];

export function Studio() {
  useStore();
  useEffect(() => { start(); }, []);
  const on = !!s.open;
  useEffect(() => { document.title = on ? `${s.title} · Mike Eka studio` : 'Mike Eka studio'; });
  const name = [s.over && 'over', s.drag && 'moving', on && !s.open!.track && 'no-track'].filter(Boolean).join(' ');

  return (
    <div className={`studio ${name}`} data-panel={s.panel}>
      <Top />
      <nav className="tabs" aria-label="Panels">
        {PANELS.map(([id, text]) => <button key={id} type="button" aria-current={s.panel === id} onClick={() => showPanel(id)}>{text}</button>)}
      </nav>
      <Library />
      <Editor />
      <Details />
      <Timeline />
      <div className="toast" role="status" hidden={!s.toast}>
        <span>{s.toast?.text}</span>
        {s.toast?.action && <button className="b" type="button" onClick={() => { const { go } = s.toast!; toast(); go?.(); }}>{s.toast.action}</button>}
        <button className="b" type="button" onClick={() => toast()}>Close</button>
      </div>
      {!PUBLIC && <AddSong />}
      <PasteWords />
      {PUBLIC && <SendFix />}
      <Dialog id="replace-box" aria-labelledby="replace-title" aria-describedby="replace-text" open={!!s.replacing} onClose={() => { s.replacing = null; draw(); }}>
        <form onSubmit={(e) => { e.preventDefault(); const { use } = s.replacing!; s.replacing = null; drawNow(); use(); }}>
          <h2 id="replace-title">Replace the words?</h2>
          <p id="replace-text">{s.replacing?.text}</p>
          <div className="buttons end"><button className="b" type="button" onClick={() => { s.replacing = null; draw(); }}>Cancel</button><button className="b main" type="submit">Replace</button></div>
        </form>
      </Dialog>
      <Dialog id="help-box" aria-labelledby="help-title" open={s.help} onClose={() => { s.help = false; draw(); }}>
        <h2 id="help-title">Shortcuts</h2>
        <dl>{KEYS.map(([key, what]) => [<dt key={`${what}k`}>{key.split(' ').map((k) => <span key={k}><kbd>{k}</kbd> </span>)}</dt>, <dd key={what}>{what}</dd>])}</dl>
        <div className="buttons end"><button className="b" type="button" onClick={() => { s.help = false; draw(); }}>Close</button></div>
      </Dialog>
    </div>
  );
}

function Top() {
  const on = !!s.open;
  const ok = !!s.open?.track && singable();
  const now = s.jobs.find((j) => j.state === 'running');
  const waiting = s.jobs.filter((j) => j.state === 'waiting').length;
  const leave = async (to: string) => { if (await save()) location.href = to; };
  const toParty = { href: s.dashboard, onClick: (e: MouseEvent) => { if (s.dirty) { e.preventDefault(); leave(s.dashboard); } } };
  const logo = <img src={icon.src} alt="Mike Eka" width="28" height="28" />;
  return (
    <header className="top">
      {s.dashboard ? <a className="home" title="Back to party" {...toParty}>{logo}</a> : logo}
      <h1>Studio</h1>
      <p className="song-name">{s.open ? s.title || s.open.id : ''}</p>
      <p className="status">{now && `${now.title}: ${doing(now)}${waiting ? `, ${waiting} waiting` : ''}`}</p>
      {s.newer && <button className="b newer" type="button" title="There’s a newer version of the Studio" onClick={() => location.reload()}>Reload to update</button>}
      <button className="b" id="undo" type="button" title="Undo (⌘Z)" disabled={!s.past.length} onClick={press(undo)}>Undo</button>
      <button className="b" id="save" type="button" title={PUBLIC ? 'Save in this browser (⌘S)' : 'Save (⌘S)'} disabled={!s.dirty} onClick={() => save()}>{s.open && !s.dirty ? 'Saved' : 'Save'}</button>
      <button className="b" id="help" type="button" title="Shortcuts (?)" onClick={() => { s.help = true; draw(); }}>Shortcuts</button>
      {s.dashboard && <a className="b" {...toParty}>Back to party</a>}
      {PUBLIC && s.repo && <button className="b main" id="send" type="button" title={on ? 'Send your words and times to be added to the site' : 'Choose a song first'}
        disabled={!on || !s.lines.length || !(s.dirty || hasDraft(s.open!.id))} onClick={() => sendFix()}>Send it in</button>}
      {!PUBLIC && <button className="b main" id="sing" type="button" disabled={!ok || !s.dashboard}
        title={ok ? 'Save, and open this song on the party screen' : 'Time at least one line first'}
        onClick={() => leave(`${s.dashboard}/?song=${encodeURIComponent(s.open!.id)}`)}>Sing it</button>}
    </header>
  );
}

// ---------------------------------------------------------------- the whole page

function onKey(e: KeyboardEvent) {
  const at = e.target as HTMLElement;
  if (e.metaKey || e.ctrlKey) {
    if (e.key === 's') { e.preventDefault(); save(); }
    // In a text box, undo belongs to the text.
    if (e.key === 'z' && !e.shiftKey && !at.closest('input:not([type=radio],[readonly]), textarea')) { e.preventDefault(); undo(); }
    return;
  }
  if (e.isComposing || document.querySelector('dialog[open]')) return;
  if (e.altKey && !e.shiftKey && ['ArrowUp', 'ArrowDown'].includes(e.key) && s.open && s.lines.length
    && (at.closest('#rows') || !at.closest('input, textarea, select, #deck'))) {
    e.preventDefault();
    const k = Number(at.closest<HTMLElement>('.head')?.dataset.section ?? sectionAt(sectionsOf(s.lines), s.sel));
    shift(k, k + (e.key === 'ArrowUp' ? -1 : 1));
    return;
  }
  if (e.altKey) return;
  if (at.closest('input:not([type=radio],[readonly]), textarea, select')) {
    if (e.key === 'Escape') { at.blur(); focusTable(); }
    return;
  }
  const pressing = at.closest('button, a, summary, [type=radio]'); // its own Space, Enter and arrows
  const songs: Record<string, () => void> = {
    n: () => { if (PUBLIC) location.href = REQUEST; else openAdd(); }, '/': () => { showPanel('library'); drawNow(); document.getElementById('search')!.focus(); }, '?': () => { s.help = true; draw(); },
  };
  const song: Record<string, () => void> = {
    t: () => setTapping(!s.tapping), Home: () => seek(0), '[': () => changeFill(-1), ']': () => changeFill(1),
    '+': () => zoomTo(s.zoom * 1.6), '=': () => zoomTo(s.zoom * 1.6), '-': () => zoomTo(s.zoom / 1.6), 0: () => zoomTo(1),
    ...(s.tapping && { Escape: () => setTapping(false) }),
    ...(!pressing && {
      ' ': togglePlay,
      ArrowUp: () => step(-1), ArrowDown: () => step(1),
      ArrowLeft: () => nudge(e.shiftKey ? -1 : -0.1), ArrowRight: () => nudge(e.shiftKey ? 1 : 0.1),
      Enter: () => { if (e.repeat) return; if (s.tapping) tap(); else focusCell(s.sel, 'lyric'); },
      ...(s.tapping && { Backspace: undo }),
    }),
  };
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const does = songs[key] || (s.open && song[key]);
  if (!does) return;
  e.preventDefault();
  does();
}

// A file dropped anywhere on the page counts, and never opens in its place.
function onDrag(e: DragEvent) {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  if (PUBLIC) return;
  const over = e.type === 'dragover';
  if (s.over !== over) { s.over = over; draw(); }
  const f = e.type === 'drop' && e.dataTransfer.files[0];
  if (!f) return;
  if (isSubs(f)) { importSubs(f); return; }
  openAdd();
  s.add.from = 'file';
  chooseFile(f);
}

// A tab left open while the studio is updated would go on showing the old one.
// It says so, and leaves the reloading to the person.
async function checkVersion() {
  if (document.hidden || s.newer) return;
  const now = await fetch('/version').then((r) => r.json()).then((x) => x.version, () => null); // it may be restarting
  if (now && now !== process.env.BUILD) { s.newer = true; draw(); }
}

let started = false;
async function start() {
  if (started) return;
  started = true;
  startPlayer();
  addEventListener('keydown', onKey);
  for (const type of ['dragover', 'dragleave', 'drop'] as const) addEventListener(type, onDrag);
  addEventListener('hashchange', show);
  addEventListener('pagehide', keepTyped);
  addEventListener('beforeunload', (e) => { if (s.dirty) e.preventDefault(); });
  if (!PUBLIC) {
    setInterval(checkVersion, 20000);
    for (const type of ['focus', 'pageshow']) addEventListener(type, checkVersion);
    document.addEventListener('visibilitychange', checkVersion);
  }
  document.fonts.addEventListener('loadingdone', draw);

  const wasAdding = !PUBLIC && bringBackTyped();
  readDraft();
  await attempt(refresh)();
  showPanel(location.hash.length > 1 ? 'editor' : 'library');
  await show();
  if (wasAdding) openAdd();
  poll();
}

