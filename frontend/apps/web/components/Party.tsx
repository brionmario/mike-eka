'use client';

import { useEffect, useLayoutEffect, useState } from 'react';
import { names } from '@mike-eka/shared/lineup.js';
import logo from '@mike-eka/shared/assets/logo.svg';
import { begin, fullScreen, goHome, keepAwake, keepHistory, openLineup, passTheMic, s, staging, start, unlockSound, useStore } from '@/lib/party';
import { Book } from './Book';
import { Dock } from './Dock';
import { Lineup, LineupButton } from './Lineup';
import { PassTheMic, drawCount } from './PassTheMic';
import { Playlist } from './Playlist';
import { Stage, drawLyrics } from './Stage';

const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function Party() {
  useStore();
  const [canFill, setCanFill] = useState(false);
  const on = staging();

  useEffect(() => {
    start();
    setCanFill(document.fullscreenEnabled);
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const gone = (now - last) / 1000;
      last = now;
      if (s.screen === 'next' && s.queue.length && !s.held) {
        s.left -= Math.min(gone, 1); // a hidden tab doesn't skip the countdown
        if (s.left <= 0) begin();
        else drawCount();
      } else if (staging()) drawLyrics();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(keepHistory);

  // The styles look at the page as a whole.
  useBeforePaint(() => {
    document.body.classList.toggle('staging', on);
    document.body.classList.toggle('paneled', on && !!s.panel);
    document.body.classList.toggle('paused', !s.playing);
    keepAwake();
  });

  return (
    <>
      <div id="party" hidden={s.screen === 'next'}>
        <header id="top">
          <a className="home" href="./" aria-label="Mike Eka, home" onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab or window
            e.preventDefault();
            goHome();
            scrollTo(0, 0);
          }}><img className="logo" src={logo.src} alt="" /></a>
          <LineupButton onClick={openLineup} />
          {process.env.STUDIO_URL && <a className="btn quiet" href={process.env.STUDIO_URL} style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>Studio</a>}
          {canFill && <button className="btn quiet" id="fullscreen" type="button" onClick={fullScreen}>Full screen</button>}
        </header>
        <div className="cols">
          {on && <Stage />}
          <Book hidden={on && s.panel !== 'book'} />
          <Playlist hidden={on ? s.panel !== 'line' : s.view === 'ask'} onStart={() => { passTheMic(null); unlockSound(); }} />
        </div>
        {on && <Dock who={names(s.cur!.who)} />}
      </div>
      <Lineup />
      {s.screen === 'next' && <PassTheMic />}
    </>
  );
}
