'use client';

import { names } from '@mike-eka/shared/lineup.js';
import { closePanel, colour, moveUp, newParty, remove, s, song, switchTurns } from '@/lib/party';
import { CROSS, Head, Icon } from './bits';

export function Playlist({ hidden, onStart }: { hidden: boolean; onStart: () => void }) {
  return (
    <aside id="line" aria-label="Playlist" hidden={hidden}>
      <div className="panel-head">
        <h2>Playlist</h2>
        <button className="switch" type="button" role="switch" aria-checked={s.turns} onClick={switchTurns}>Take turns<span className="track"><span /></span></button>
        <button className="btn quiet only-stage" type="button" onClick={closePanel}>Close</button>
      </div>
      <div className="queue">
        {s.queue.map((e, i) => {
          const who = names(e.who);
          return (
            <div className="entry" key={e.n}>
              <svg aria-hidden="true" className="cable" width="72" height="72" viewBox="0 0 72 92" preserveAspectRatio="none"><path d="M36 0C36 16 14 28 14 46S36 76 36 92" /></svg>
              <Head c={colour(e.who)} />
              <div><b>{who}</b><small>{song(e.song).title}</small></div>
              {i > 0 && <button type="button" className="icon" aria-label={`Move ${who} up`} onClick={() => moveUp(i)}><Icon size={24} box={24} path="M5 14L12 7L19 14" /></button>}
              <button type="button" className="icon" aria-label={`Remove ${who}’s song`} onClick={() => remove(e)}><Icon size={24} box={24} path={CROSS} /></button>
            </div>
          );
        })}
        {!s.queue.length && <p>Nobody’s in line yet. Pick a song and choose who sings it.</p>}
        {!s.cur && s.singers.length + s.queue.length > 0 && (
          <button type="button" className="btn text" onClick={newParty}>{s.clearing ? 'Tap again to clear all songs and names' : 'New party'}</button>
        )}
      </div>
      {!s.cur && s.queue.length > 0 && <button className="btn yellow huge" id="start" type="button" onClick={onStart}>Start singing</button>}
    </aside>
  );
}
