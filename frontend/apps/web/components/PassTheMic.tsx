'use client';

import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { names } from '@mike-eka/shared/lineup.js';
import { credit } from '@mike-eka/shared/sheet.js';
import mike from '@mike-eka/shared/assets/mike-big.svg';
import { WAIT, begin, colour, draw, goHome, load, s, singLater, song, surprise, unlockSound, type Song } from '@/lib/party';
import { BackButton, Head } from './bits';

const size = (big: string, small: string) => ({ '--size': big, '--size-small': small }) as CSSProperties;

export function PassTheMic() {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => { box.current!.querySelector<HTMLElement>('.dark')?.focus({ preventScroll: true }); }, []);
  useLayoutEffect(drawCount);

  const up = s.queue[0];
  const who = up ? names(up.who) : '';
  const fit = (max: number, space: number) => `${Math.min(max, space / Math.max(1, who.length * 0.56)).toFixed(1)}vw`;
  const by = up && credit(song(up.song) as Required<Song>);

  return (
    <main id="next" ref={box}>
      <div className="next-text">
        <BackButton onClick={goHome}>Back to songs</BackButton>
        <div id="clap">{s.prev && <span>අත්පුඩි! That was {names(s.prev)}.</span>}</div>
        {up ? (
          <div key="up">
            <p className="after-now" lang="si">ඊළඟට</p>
            <h1 className="wipe" id="up-who" style={size(fit(11.6, 54), fit(19, 84))}>{who}</h1>
            <p className="up-song">{song(up.song).title}{by && <small>{by}</small>}</p>
            <p className="count" id="count" />
            <div className="row">
              <button type="button" className="btn dark" onClick={begin}>Start now</button>
              <button type="button" className="btn outline" onClick={() => { s.held = !s.held; if (!s.held) s.left = WAIT; draw(); }}>{s.held ? 'Count down again' : 'Wait a minute'}</button>
              {s.queue.length > 1 && <button type="button" className="btn outline" onClick={singLater}>Sing later</button>}
            </div>
          </div>
        ) : (
          <div key="empty">
            <h1 lang="si" style={size('8vw', '13vw')}>ඊළඟට කවුද?</h1>
            <p className="up-song">The playlist is empty. Who’s taking the mic?</p>
            <div className="row">
              <button type="button" className="btn dark" onClick={goHome}>Pick a song</button>
              <button type="button" className="btn outline" onClick={() => { surprise(); if (s.queue[0]) load(s.queue[0]); unlockSound(); }}>Surprise us</button>
            </div>
          </div>
        )}
        <div className="then">
          {up && (
            <>
              {s.queue.length > 1 && <span>Then</span>}
              {s.queue.slice(1, 4).map((e) => <span className="pill" key={e.n}><Head c={colour(e.who)} />{names(e.who)}</span>)}
              <button type="button" className="btn text" onClick={goHome}>Change the playlist</button>
            </>
          )}
        </div>
      </div>
      <img className="bigmike" src={mike.src} alt="" />
    </main>
  );
}

// Runs on every frame while it counts down.
export function drawCount() {
  const count = document.getElementById('count');
  if (!count) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const secs = Math.ceil(s.left);
  document.getElementById('up-who')!.style.setProperty('--p', `${(1 - (calm ? secs : s.left) / WAIT) * 100}%`);
  const text = s.held ? 'Take your time. Press start when you’re ready.' : `Grab the mic. Starting in ${secs}`;
  if (count.textContent !== text) count.textContent = text;
}
