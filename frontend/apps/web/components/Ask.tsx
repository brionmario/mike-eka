'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { issueLink, youtubeId } from '@mike-eka/shared/requests.js';
import { closeAsk, draw, newAsk, s } from '@/lib/party';

type Key = 'link' | 'song' | 'singer' | 'cover' | 'lyrics' | 'chords';
const set = (key: Key) => (e: { target: { value: string } }) => { s.ask[key] = e.target.value; draw(); };
const Optional = ({ children }: { children: ReactNode }) => <span>{children} <small>(optional)</small></span>;

export function Ask() {
  const first = useRef<HTMLInputElement>(null);
  const a = s.ask;
  useEffect(() => { first.current?.focus(); }, [a.sent]);
  if (a.sent) return <div id="ask"><Sent /></div>;

  const id = youtubeId(a.link);
  const have = id && s.songs.find((x) => x.youtube === id);
  const hint = !s.repo ? 'Requests open once this site is on GitHub.'
    : !a.link.trim() ? 'Any youtube.com or youtu.be link works.'
      : have ? `That’s already in the songbook: ${have.title}.`
        : id ? 'That link works.' : 'That’s not a link to a YouTube video. Copy it from the video’s Share button.';
  const ready = !!(s.repo && id && !have && a.song.trim());
  const send = () => {
    const { url, paste } = issueLink(s.repo, a) as { url: string; paste: Key[] };
    window.open(url, '_blank', 'noopener');
    s.ask = newAsk({ song: a.song.trim(), url, paste: paste.map((key) => ({ key, text: a[key] })) });
    draw();
  };
  const field = { maxLength: 200, autoComplete: 'off' };
  const area = { rows: 5, maxLength: 20000, spellCheck: false };

  return (
    <div id="ask">
      <form className="card day" onSubmit={(e) => { e.preventDefault(); if (ready) send(); }}>
        <h2>Request a song</h2>
        <label>YouTube link<input ref={first} {...field} inputMode="url" placeholder="Paste a YouTube link" aria-describedby="hint" value={a.link} onChange={set('link')} /></label>
        <p className="hint" id="hint" aria-live="polite">{hint}</p>
        <label>Song name<input {...field} value={a.song} onChange={set('song')} /></label>
        <label><Optional>Original artist</Optional><input {...field} value={a.singer} onChange={set('singer')} /></label>
        <label><Optional>Cover artist</Optional><input {...field} placeholder="If someone else is singing" value={a.cover} onChange={set('cover')} /></label>
        <label><Optional>Lyrics</Optional><textarea {...area} value={a.lyrics} onChange={set('lyrics')} /></label>
        <label><Optional>Chords</Optional><textarea {...area} className="chord-sheet" wrap="off" placeholder="Chords or a chord sheet" value={a.chords} onChange={set('chords')} /></label>
        <button type="submit" className="btn dark big" disabled={!ready}>Continue on GitHub</button>
        <p className="hint">GitHub opens with this filled in. Sign in there and submit it.</p>
      </form>
    </div>
  );
}

function Sent() {
  const sent = s.ask.sent!;
  return (
    <div className="card day">
      <h2>Finish your request on GitHub</h2>
      {sent.paste.length > 0 && <p>{`The ${sent.paste.map((p) => p.key).join(' and ')} were too long to fill in for you. Copy and paste them on GitHub.`}</p>}
      {sent.paste.map((p) => <CopyBox key={p.key} what={p.key} text={p.text} />)}
      <p>Submit the page that opened. Here’s what happens to <b>{sent.song}</b> after that:</p>
      <ol><li>A maintainer says yes or no.</li><li>The karaoke track gets made.</li><li>Someone checks the words and timing.</li><li>It shows up in the songbook.</li></ol>
      <button type="button" className="btn dark big" onClick={closeAsk}>Back to the songs</button>
      <a className="text" href={sent.url} target="_blank" rel="noopener">Didn’t open? Open GitHub</a>
      <button type="button" className="btn text" onClick={() => { s.ask.sent = null; draw(); }}>Request another</button>
    </div>
  );
}

// Text that didn't fit in the link, ready to paste into GitHub.
function CopyBox({ what, text }: { what: string; text: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [label, setLabel] = useState(`Copy the ${what}`);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setLabel('Copied');
    } catch {
      box.current!.focus();
      box.current!.select();
      setLabel('Selected. Copy it now');
    }
  };
  return (
    <div className="copy">
      <textarea ref={box} rows={3} readOnly wrap="off" aria-label={what === 'chords' ? 'Your chords' : 'Your lyrics'} value={text} />
      <button type="button" className="btn dark" onClick={copy}>{label}</button>
    </div>
  );
}

export function Requests() {
  const r = s.requests;
  if (!s.repo) return <p>Requests will show here once this site is on GitHub.</p>;
  if (r === null) return <p>Looking for requests…</p>;
  if (r === 'failed') {
    const all = `https://github.com/${s.repo}/issues?q=${encodeURIComponent('is:issue is:open label:song-request')}`;
    return <p>Couldn’t reach GitHub. <a href={all} target="_blank" rel="noopener">See the requests there</a>.</p>;
  }
  if (!r.length) return <p>No requests right now. Yours could be first.</p>;
  return r.map((x) => (
    <a className="request" key={x.url} href={x.url} target="_blank" rel="noopener">
      <b>{x.title}</b><span className="steps" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i <= x.stage ? 'done' : ''} />)}</span>{x.status}
    </a>
  ));
}
