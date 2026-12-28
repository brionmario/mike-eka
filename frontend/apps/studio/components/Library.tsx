'use client';

import { matches } from '@mike-eka/shared/search.js';
import { credit } from '@mike-eka/shared/sheet.js';
import { openAdd, useFile } from '@/lib/adding';
import { converting } from '@/lib/editor';
import { dismiss, goTo, retry } from '@/lib/library';
import { PUBLIC, REQUEST } from '@/lib/published';
import { draw, s, type Job, type Row } from '@/lib/state';

function stateOf(x: Row) {
  const job = !x.track && converting(x.id);
  if (job) return job.state === 'failed' ? ['Track didn’t work', 'bad'] : ['Making its track', 'busy'];
  if (!x.track) return ['Track missing', 'bad'];
  if (!x.words) return ['Needs words', ''];
  if (x.timed < x.words) return [`Needs timing ${x.timed}/${x.words}`, ''];
  return ['Ready', 'ready'];
}

export function Library() {
  const found = s.songs.filter((x) => !s.q.trim() || matches({ ...x, titleEn: '' }, s.q));
  return (
    <aside className="panel library" aria-label="Songs">
      <div className="panel-top">
        <input id="search" type="search" aria-label="Search songs" placeholder="Search songs" autoComplete="off" value={s.q} onChange={(e) => { s.q = e.target.value; draw(); }} />
        {PUBLIC ? <a className="b" title="Request a song (N)" href={REQUEST}>Request a song</a>
          : <button className="b" type="button" title="Add a song (N)" onClick={() => openAdd()}>Add song</button>}
      </div>
      <div className="scroll">
        {s.jobs.filter((j) => j.kind === 'convert' && j.state !== 'done').map((j) => <JobRow key={j.id} j={j} />)}
        {found.map((x) => {
          const [text, cls] = stateOf(x);
          return (
            <button key={x.id} type="button" className="entry-row" title={[x.title, credit(x)].filter(Boolean).join('\n')} aria-current={s.open?.id === x.id} onClick={() => goTo(x.id)}>
              <b>{x.title}</b><small><span>{credit(x)}</span><span className={`state ${cls}`}>{text}</span></small>
            </button>
          );
        })}
        {!found.length && s.shown && <p className="blank">{s.q.trim() ? 'No songs match.' : 'No songs yet.'}</p>}
      </div>
    </aside>
  );
}

export const doing = (j: Job) => {
  const pct = Math.round(j.progress * 100);
  return j.state === 'waiting' ? 'Waiting its turn' : `${j.phase || 'Starting'}${pct && pct < 100 ? ` ${pct}%` : ''}`;
};

export function JobRow({ j }: { j: Job }) {
  const remove = (text: string) => <button type="button" className="b" onClick={() => dismiss(j)}>{text}</button>;
  const name = j.kind === 'video' ? 'Video' : j.title;
  if (j.state === 'failed') {
    return (
      <div className="entry-row">
        <b title={name}>{name}</b><p className="state bad">{j.error}</p>
        {j.details && <details><summary>Details</summary><pre>{j.details}</pre></details>}
        <div className="buttons">
          <button type="button" className="b" onClick={() => retry(j)}>Try again</button>
          {j.problem === 'download' && <button type="button" className="b" onClick={() => useFile(j)}>Use a file</button>}
          {remove('Remove')}
        </div>
      </div>
    );
  }
  if (j.state === 'done') {
    return (
      <div className="entry-row">
        <p className="state ready">Saved as videos/{j.output}</p>
        <div className="buttons"><a className="b" href={`/api/video?name=${encodeURIComponent(j.output!)}`} target="_blank">Watch</a>{remove('Clear')}</div>
      </div>
    );
  }
  const pct = Math.round(j.progress * 100);
  return (
    <div className="entry-row">
      <b title={name}>{name}</b>
      <small><span className="state busy">{doing(j)}</span>{remove('Cancel')}</small>
      <div className="meter" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={doing(j)}><i style={{ width: `${pct}%` }} /></div>
    </div>
  );
}
