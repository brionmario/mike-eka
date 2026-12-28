'use client';

import { useEffect, useRef } from 'react';
import { SINGER_HOURS } from '@mike-eka/shared/lineup.js';
import { addSinger, closeLineup, colour, draw, drawNow, s, setSingers, useStore } from '@/lib/party';
import { CROSS, Head, Icon } from './bits';

export function LineupButton({ onClick }: { onClick: () => void }) {
  return <button className="btn quiet" type="button" onClick={onClick}>{s.singers.length ? `Line-up · ${s.singers.length}` : 'Line-up'}</button>;
}

export function Lineup() {
  useStore();
  const box = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (s.lineup && !box.current!.open) {
      box.current!.showModal();
      name.current!.focus();
    } else if (!s.lineup && box.current!.open) box.current!.close();
  });

  return (
    <dialog id="lineup" aria-labelledby="lineup-title" ref={box} onClose={() => { if (s.lineup) closeLineup(); }}
      onClick={(e) => { if (e.target === box.current) closeLineup(); /* a tap outside it */ }}>
      <div className="panel-head">
        <h2 id="lineup-title">Line-up</h2>
        <button className="btn quiet" type="button" onClick={closeLineup}>Done</button>
      </div>
      <div id="singers">
        {s.singers.length > 0 && (
          <div className="singer-list" ref={list}>
            {s.singers.map((who) => (
              <span className="singer" key={who}>
                <Head c={colour([who])} />{who}
                <button type="button" className="icon" aria-label={`Remove ${who} from the line-up`} onClick={() => { setSingers(s.singers.filter((x) => x !== who)); draw(); }}>
                  <Icon size={20} box={24} path={CROSS} />
                </button>
              </span>
            ))}
          </div>
        )}
        <form onSubmit={(e) => {
          e.preventDefault();
          addSinger(s.singerName);
          s.singerName = '';
          drawNow();
          name.current!.focus();
          list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' });
        }}>
          <input ref={name} aria-label="Add a singer" aria-describedby="singers-hint" placeholder="Add a singer" maxLength={18} autoComplete="off"
            value={s.singerName} onChange={(e) => { s.singerName = e.target.value; draw(); }} />
          <button type="submit" className="btn quiet" disabled={!s.singerName.trim()}>Add</button>
        </form>
        <p id="singers-hint">{s.singers.length ? `Remembered on this browser for ${SINGER_HOURS} hours.` : 'No singers yet, so songs are for Everyone.'}</p>
      </div>
    </dialog>
  );
}
