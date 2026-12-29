'use client';

import { useRef } from 'react';
import { EVERYONE, names } from '@mike-eka/shared/lineup.js';
import { matches } from '@mike-eka/shared/search.js';
import { credit } from '@mike-eka/shared/sheet.js';
import { addToPlaylist, closeAsk, closePanel, colour, commitName, draw, drawNow, fixUrl, openAsk, openLineup, openSong, pick, s, surprise, type Song } from '@/lib/party';
import { Ask, Requests } from './Ask';
import { BackButton, Head, Icon } from './bits';
import { LineupButton } from './Lineup';

const TAGS: Record<string, string> = { party: 'Party', slow: 'Slow', duet: 'Duets', help: 'Help needed' };

export function Book({ hidden }: { hidden: boolean }) {
  const search = useRef<HTMLInputElement>(null);
  const tags = Object.keys(TAGS).filter((t) => s.songs.some((x) => x.tags.includes(t)));
  const kinds = ['all', ...tags, ...(s.songs.some((x) => x.needs) ? ['help'] : [])];
  const filter = kinds.includes(s.filter) ? s.filter : 'all';
  const found = s.songs.filter((x) => (filter === 'all' || (filter === 'help' ? x.needs : x.tags.includes(filter))) && (!s.q.trim() || matches(x, s.q)));

  return (
    <section id="book" aria-label="Songs" hidden={hidden}>
      <div className="panel-head only-stage">
        <h2>Add a song</h2>
        <LineupButton onClick={openLineup} />
        <button className="btn quiet" type="button" onClick={closePanel}>Close</button>
      </div>
      <h1 className="only-lobby" lang="si">මොකක්ද කියන්නේ?</h1>
      {s.view === 'songs' ? (
        <div id="songs-view">
          <div className="find">
            <label className="search">
              <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
              <input id="q" ref={search} type="search" aria-label="Search songs" placeholder="Song or singer, සිංහල or English" autoComplete="off"
                value={s.q} onChange={(e) => { Object.assign(s, { q: e.target.value, open: null }); draw(); }} />
            </label>
            <button className="btn pink big only-lobby" type="button" disabled={!s.songs.length} onClick={surprise}>Surprise us</button>
          </div>
          <div className="filters">
            {kinds.length > 1 && kinds.map((t) => (
              <button key={t} type="button" className="btn quiet" aria-pressed={filter === t} onClick={() => { s.filter = t; draw(); }}>{TAGS[t] || 'All songs'}</button>
            ))}
            <button type="button" className="btn ask" onClick={openAsk}>Request a song</button>
          </div>
          <div className="songs">
            {found.map((x) => <SongCard key={x.id} x={x} />)}
            {s.loaded && !found.length && <NothingFound onShowAll={() => { Object.assign(s, { q: '', filter: 'all' }); draw(); search.current!.focus(); }} />}
          </div>
        </div>
      ) : (
        <div id="ask-view">
          <BackButton onClick={closeAsk}>Go back</BackButton>
          <Ask />
          <Requests />
        </div>
      )}
    </section>
  );
}

function NothingFound({ onShowAll }: { onShowAll: () => void }) {
  if (s.loadError) {
    return (
      <div className="empty"><b>The songbook didn’t load.</b><p>Check the internet and try again.</p>
        <div className="row"><button type="button" className="btn yellow big" onClick={() => location.reload()}>Try again</button></div>
      </div>
    );
  }
  if (!s.songs.length) {
    return (
      <div className="empty"><b>The songbook is empty.</b><p>Request the first song.</p>
        <div className="row"><button type="button" className="btn yellow big" onClick={openAsk}>Request a song</button></div>
      </div>
    );
  }
  return (
    <div className="empty"><b>That one isn’t here yet.</b><p>Got a YouTube link? Request it and we’ll see if we can add it.</p>
      <div className="row">
        <button type="button" className="btn yellow big" onClick={openAsk}>Request this song</button>
        <button type="button" className="btn quiet big" onClick={onShowAll}>Show all songs</button>
      </div>
    </div>
  );
}

function SongCard({ x }: { x: Song }) {
  const card = useRef<HTMLDivElement>(null);
  const open = s.open === x.id;
  return (
    <div className={open ? 'song open day' : 'song'} ref={card}>
      <button type="button" className="song-top" aria-expanded={open} onClick={() => {
        openSong(open ? null : x.id);
        drawNow();
        if (!open) card.current!.scrollIntoView({ block: 'nearest' });
      }}>
        <span><b>{x.title}</b><small>{[x.titleEn, credit(x as Required<Song>)].filter(Boolean).join(' · ')}</small>
          {x.needs && <em className="flag">{x.needs === 'words' ? 'Help needed: no words yet' : 'Help needed: not timed yet'}</em>}</span>
        <Icon size={44} box={44} path="M22 13V31M13 22H31" cls="plus" />
      </button>
      {open && <WhoPicker x={x} />}
    </div>
  );
}

function WhoPicker({ x }: { x: Song }) {
  const typed = s.newName.trim();
  const who = typed ? [...s.picked.filter((p) => p !== EVERYONE), typed] : s.picked;
  return (
    <div className="who">
      <h3>Who’s singing?</h3>
      <div className="chips">
        {[EVERYONE, ...s.singers].map((name) => {
          const on = s.picked.includes(name);
          return <button key={name} type="button" className="chip" aria-pressed={on} onClick={() => pick(name)}><Head c={on ? 'pink' : colour([name])} />{name}</button>;
        })}
        <form onSubmit={(e) => { e.preventDefault(); commitName(); draw(); }}>
          <input aria-label="New singer’s name" placeholder="New name" maxLength={18} autoComplete="off" value={s.newName} onChange={(e) => { s.newName = e.target.value; draw(); }} />
        </form>
      </div>
      <button type="button" className="btn dark big" onClick={() => { commitName(); addToPlaylist(x.id, s.picked); }}>
        Add for {names(who)}
      </button>
      <Help x={x} />
    </div>
  );
}

function Help({ x }: { x: Song }) {
  return (
    <p className="help">
      {x.needs === 'words' && 'Nobody has added the words yet. '}
      {x.needs === 'timing' && 'You’ll see all the words on a page, because they don’t follow the music yet. '}
      <a href={fixUrl(x.id)}>{x.needs === 'words' ? 'Add the words' : x.needs ? 'Help time them' : 'Something wrong with the words? Fix them'}</a>
    </p>
  );
}
