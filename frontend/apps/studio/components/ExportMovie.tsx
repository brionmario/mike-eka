'use client';

import { useState } from 'react';
import { addPicture, busy, cancelMovie, choose, chooseBackground, chooseLook, closeMovie, exportMovie, frameUrl, isShort, latest, movieUrl } from '@/lib/movie';
import { LOOKS, s, type Job, type Look } from '@/lib/state';
import { Dialog } from './bits';
import { doing } from './Library';

const PARTY = 'mike-eka.png';
const nameOf = (back: string) => {
  if (back === PARTY) return 'Party';
  const name = back.replace(/\.\w+$/, '');
  return s.presets[back] ? name[0].toUpperCase() + name.slice(1) : name;
};

export function ExportMovie() {
  const open = s.movie.open && !!s.open;
  return (
    <Dialog id="movie-box" aria-labelledby="movie-title" open={open} onClose={closeMovie}>
      {open && <Inside />}
    </Dialog>
  );
}

function Inside() {
  const last = latest();
  const j = last?.id === s.movie.past ? undefined : last;
  const working = s.movie.sending || busy(j);
  const done = j?.state === 'done' ? j : undefined;
  return (
    <>
      <h2 id="movie-title">{done ? 'Your movie' : 'How should it look?'}</h2>
      {done
        ? <video key={done.id} src={movieUrl(done)} controls playsInline aria-label={`The movie of ${s.title}`} />
        : (
          <fieldset className="movie-options" disabled={working} aria-labelledby="movie-title">
            <div className="looks">{(Object.keys(LOOKS) as Look[]).map((look) => <Choice key={look} look={look} />)}</div>
            <Options />
          </fieldset>
        )}
      <Status j={j} working={working} />
      <Buttons j={j} working={working} />
    </>
  );
}

// Each picture is a moment of this song's movie, drawn by the same code that makes it.
function Choice({ look }: { look: Look }) {
  const [name, about] = LOOKS[look];
  const url = frameUrl(look);
  const [failed, setFailed] = useState('');
  return (
    <label>
      <input type="radio" name="look" checked={s.look === look} onChange={() => chooseLook(look)} />
      <span>
        {failed === url ? <i>No picture of this one, but you can still export it.</i> : <img src={url} alt="" width="1280" height="720" onError={() => setFailed(url)} />}
        <b>{name}</b><small>{about}</small>
      </span>
    </label>
  );
}

function Status({ j, working }: { j?: Job; working: boolean }) {
  const pct = Math.round((j?.progress || 0) * 100);
  if (s.movie.problem) return <p className="problem" role="alert">{s.movie.problem}</p>;
  if (working) {
    return (
      <div className="movie-status">
        <p><b>{busy(j) ? doing(j!) : 'Starting'}</b> You can close this and keep working.</p>
        <div className="meter" role="progressbar" aria-label="Making the movie" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></div>
      </div>
    );
  }
  if (j?.state === 'failed') {
    return (
      <div className="movie-status" role="alert">
        <p className="problem">{j.error}</p>
        {j.details && <details><summary>Details</summary><pre>{j.details}</pre></details>}
      </div>
    );
  }
  if (j?.state === 'done') return <p className="movie-status" role="status"><b className="state ready">{isShort(j) ? 'The first 15 seconds are ready' : 'Ready'}</b> It’s in videos/{j.output}</p>;
  return <p className="movie-status">Full HD MP4, with the karaoke track</p>;
}

function Options() {
  const backs = [...new Set([...(s.images.includes(PARTY) ? [PARTY] : []), ...Object.keys(s.presets), ...s.images, s.background])];
  return (
    <div className="movie-row">
      <div className="either" role="group" aria-label="Length">
        {([[false, 'Whole song'], [true, 'First 15 seconds']] as const).map(([short, text]) => (
          <label key={text}><input type="radio" name="length" checked={s.movie.short === short} onChange={() => choose(() => { s.movie.short = short; })} /><span>{text}</span></label>
        ))}
      </div>
      <label className="tick" title="The next line, just before the singing starts"><input type="checkbox" checked={s.upNext} onChange={(e) => choose(() => { s.upNext = e.target.checked; })} />Show up next</label>
      {s.look === 'stage' && (
        <details className="movie-backs">
          <summary>Change the background</summary>
          <div className="backs" role="group" aria-label="Background">
            {backs.map((back) => (
              <label key={back} title={nameOf(back)}>
                <input type="radio" name="back" checked={back === s.background} onChange={() => chooseBackground(back)} />
                <span style={{ backgroundImage: s.presets[back] ? `linear-gradient(${s.presets[back].join(',')})` : `url("/api/background?name=${encodeURIComponent(back)}")` }} />
                <small>{nameOf(back)}</small>
              </label>
            ))}
          </div>
          <label className="b file">Add a picture<input type="file" className="sr" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; addPicture(f); }} /></label>
        </details>
      )}
    </div>
  );
}

function Buttons({ j, working }: { j?: Job; working: boolean }) {
  const close = <button className="b" type="button" onClick={closeMovie}>Close</button>;
  if (working) return <div className="buttons end">{busy(j) && <button className="b" type="button" onClick={() => cancelMovie(j!)}>Cancel export</button>}{close}</div>;
  if (j?.state === 'done') {
    const save = <a className={`b ${isShort(j) ? '' : 'main'}`} href={movieUrl(j)} download={j.output}>Download a copy</a>;
    return (
      <div className="buttons end">
        {close}<button className="b" type="button" onClick={() => choose(() => {})}>Change the look</button>{save}
        {isShort(j) && <button className="b main" type="button" onClick={() => { s.movie.short = false; exportMovie(); }}>Export the whole song</button>}
      </div>
    );
  }
  return <div className="buttons end">{close}<button className="b main" type="button" onClick={() => exportMovie()}>{j?.state === 'failed' ? 'Try again' : 'Export movie'}</button></div>;
}
