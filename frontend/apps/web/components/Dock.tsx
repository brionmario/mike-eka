'use client';

import { names } from '@mike-eka/shared/lineup.js';
import { audio, colour, draw, passTheMic, play, s, seek, save, song, togglePanel, togglePlay } from '@/lib/party';
import { Head } from './bits';
import { AutoScroll, toTop } from './Stage';

export function Dock({ who }: { who: string }) {
  const x = song(s.cur!.song);
  const next = s.queue[0];
  return (
    <footer id="dock">
      {x.needs === 'timing' && !s.panel && <AutoScroll />}
      <div className="progress">
        <div id="bar" />
        <input id="seek" type="range" aria-label="Place in the song" min="0" max="0" step="0.1" defaultValue="0" onChange={(e) => seek(Number(e.target.value))} />
      </div>
      <div className="dock-row">
        <div className="singing">
          <Head c="pink" />
          <div><div className="cur-who">{who}</div><div className="cur-song">{x.title}</div><div className="cur-time" id="time" /></div>
        </div>
        <div className="controls">
          <button className="btn quiet" type="button" onClick={() => { audio.currentTime = 0; toTop(); play(); }}>Restart</button>
          <button className="play" id="play" type="button" aria-label={s.playing ? 'Pause' : 'Play'} onClick={togglePlay}>
            <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32"><path className="i-pause" d="M9 7H11V25H9ZM21 7H23V25H21Z" /><path className="i-play" d="M11 7L25 16L11 25Z" /></svg>
          </button>
          <button className="btn quiet" type="button" onClick={() => passTheMic(s.cur!.who)}>Next singer</button>
        </div>
        <div className="after">
          {(x.sheet || x.lines).some((l) => l.chords) && <button className="btn quiet" id="chords" type="button" aria-pressed={s.chords} onClick={() => { s.chords = !s.chords; save(); draw(); }}>Chords</button>}
          <button className="next-up" type="button" aria-label={next ? `Open playlist. Next to sing: ${names(next.who)}` : 'Open playlist'} onClick={() => togglePanel('line')}>
            <Head c={next ? colour(next.who) : 'coconut'} />
            <span><small>Next to sing</small><b>{next ? names(next.who) : 'Nobody yet'}</b></span>
          </button>
          <button className="btn pink big" type="button" onClick={() => togglePanel('book')}>Add a song</button>
        </div>
      </div>
    </footer>
  );
}
