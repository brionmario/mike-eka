'use client';

import { Fragment, useEffect, useLayoutEffect, useRef } from 'react';
import { layOutLyric } from '@mike-eka/shared/stage.js';
import { answerGuess, closePaste, dropIntro, pasteNext, pasteStep, pastedLines, setKind, setStart, unwrite } from '@/lib/adding';
import { PASTED } from '@/lib/sections.js';
import { draw, s, some, type How, type List } from '@/lib/state';
import { canBe, guessSections, lacksIntro, offerSections, placesFor, stats } from '@/lib/words.js';
import { Dialog } from './bits';

const KINDS: Record<string, string> = { words: 'Words', chords: 'Chords', section: 'Section', skip: 'Leave out' };

export function PasteWords() {
  const p = s.paste;
  const { step, adding, matched, update, how } = p;
  const { words } = stats(s.lines);
  const busy = !adding && words > 0;
  const next = adding ? (step === 2 && matched ? 'Next' : 'Done')
    : step === 1 || (step === 2 && busy && how === 'match') ? 'Next'
      : step === 2 && busy && how === 'update' ? 'Update words' : step === 2 && busy && how === 'replace' ? 'Replace words' : 'Use these lines';

  useEffect(() => {
    if (s.pasting) document.getElementById(['paste-text', 'sorted', 'matched'][step - 1])?.focus();
  }, [s.pasting, step]);

  const choice = (value: How, text: string) => (
    <label className="tick"><input type="radio" name="how" value={value} checked={how === value} onChange={() => { p.how = value; draw(); }} /><span>{text}</span></label>
  );

  return (
    <Dialog id="paste-box" className={step > 1 ? 'wide' : ''} aria-labelledby="paste-title" open={s.pasting} onClose={closePaste}>
      <form onSubmit={(e) => { e.preventDefault(); pasteNext(); }}>
        <h2 id="paste-title">{['Paste words', 'Check the lines', 'Check the chords'][step - 1]}</h2>
        {step === 1 && (
          <label>{busy ? 'This song has words already. Paste all of them again with your changes, and the lines that are still there keep their times.' : 'Copy the words from any page, with or without chords. You can check them next.'}
            <textarea id="paste-text" rows={14} spellCheck={false} value={p.text} onChange={(e) => { p.text = e.target.value; draw(); }} /></label>
        )}
        {step === 2 && (
          <div data-step="2">
            <p aria-live="polite">{p.said}</p>
            <Guess />
            <Sorted />
            {busy && (
              <fieldset id="paste-how"><legend>This song already has words</legend>
                {update && choice('update', `Update them: ${[some(update.kept, 'line stays, with its time', 'lines stay, with their times'), update.added && `${some(update.added, 'is', 'are')} new`, update.gone && `${some(update.gone, 'goes', 'go')}`].filter(Boolean).join(', ')}.`)}
                {matched && choice('match', p.mine ? 'Keep the chords, and put them over these words' : 'Keep the words, and put these chords over them')}
                {choice('replace', `Replace ${words === 1 ? 'the line' : `all ${words} lines`}. You can undo this.`)}
                {choice('add', `Add these after line ${s.sel + 1}`)}
                {p.one && !matched && <p className="tip">These words don’t match the ones this song has, so the chords can’t be moved over.</p>}
              </fieldset>
            )}
          </div>
        )}
        {step === 3 && <Matched />}
        <div className="buttons end">
          {!adding && <button className="b" type="button" onClick={closePaste}>Cancel</button>}
          {step > (adding ? 2 : 1) && <button className="b" type="button" onClick={() => pasteStep(step - 1)}>Back</button>}
          <button className="b main" type="submit" disabled={!adding && step === 2 && !pastedLines()[0]?.length}>{next}</button>
        </div>
      </form>
    </Dialog>
  );
}

// Offered, never filled in without asking.
function Guess() {
  const lists = s.paste.lists.filter((l) => l.items.length);
  if (!lists.length || lists.some((l) => l.asked)) return null;
  const hasNames = (l: List) => l.items.some((x) => x.starts || x.kind === 'section');
  const named = lists.some(hasNames);
  // Of two pastes, the one that knows its sections. An intro in either will do.
  const list = lists.find(named ? hasNames : (l) => guessSections(l.items).length > 0) || lists[0];
  const intro = s.paste.how !== 'add' && !(s.paste.how === 'update' && s.lines[0] && !s.lines[0].lyric.trim()) && lists.every((l) => lacksIntro(l.items));
  const sections: { i: number; name: string }[] = intro ? offerSections(list.items) : named ? [] : guessSections(list.items);
  if (!intro && !sections.length) return null;
  return (
    <div className="guess" role="group" aria-label="Sections">
      {named ? <p>There’s no <b>intro</b>. Add a line for the music before the singing?{sections.length > 0 && ' The lines under it will be a verse.'}</p>
        : <p>These look like the sections: <b>{[...(intro ? ['Intro'] : []), ...sections.map((x) => x.name)].join(', ')}</b>. Fill them in? You can change each one.</p>}
      <button className="b" type="button" onClick={() => answerGuess(list)}>No</button>
      <button className="b hot" type="button" onClick={() => answerGuess(list, sections, intro)}>{named ? 'Add intro' : 'Fill in'}</button>
    </div>
  );
}

function Sorted() {
  const lists = s.paste.lists.filter((l) => l.items.length);
  return (
    <div className="sorted" id="sorted" tabIndex={-1}>
      {lists.flatMap((list, n) => [
        lists.length > 1 && <h3 key={`name-${n}`}>{list.name}</h3>,
        <Items key={`items-${n}`} list={list} />,
      ])}
    </div>
  );
}

const names = PASTED.map((x) => <option key={x} value={x}>{x}</option>);

function Items({ list }: { list: List }) {
  const places = placesFor(list.items);
  return list.items.map((item, i) => (item.kind === 'intro' ? (
    <div key={i} className="starts on">
      <select aria-label="Intro" value="Intro" onChange={() => dropIntro(list)}><option value="">No intro</option><option>Intro</option></select>
      <small>Music before the singing</small>
    </div>
  ) : (
    <Fragment key={i}>
      {(places[i] === 'here' || item.starts) && (
        <div className={item.starts ? 'starts on' : 'starts'}>
          <select aria-label={`Section starting at line ${i + 1}`} value={item.starts || ''} onChange={(e) => setStart(list, item, e.target.value)}>
            <option value="">{item.starts ? 'No section' : 'Add section'}</option>
            {item.starts && !PASTED.includes(item.starts) && <option value={item.starts}>{item.starts}</option>}
            {names}
          </select>
        </div>
      )}
      {item.wrote && (
        <div className="wrote">
          <small>{item.wrote.text ? <>Written in full from “{item.wrote.text.trim()}”</> : 'Written in full from the heading'}</small>
          <button className="b" type="button" onClick={() => unwrite(list, item)}>Put back</button>
        </div>
      )}
      <div className={`is-${item.kind}`}>
        <select aria-label={`Line ${i + 1} is`} value={item.kind} onChange={(e) => {
          const [, name] = e.target.value.split('starts:');
          if (name) setStart(list, item, name);
          else setKind(list, item, e.target.value);
        }}>
          {(item.t === null ? canBe(item.text) : ['words', 'skip']).map((k: string) => <option key={k} value={k}>{KINDS[k]}</option>)}
          {places[i] === 'could' && !item.starts && <optgroup label="Start a section here">{PASTED.map((x) => <option key={x} value={`starts:${x}`}>{x}</option>)}</optgroup>}
        </select>
        <span>{item.text}</span>
      </div>
    </Fragment>
  )));
}

function Matched() {
  const box = useRef<HTMLDivElement>(null);
  const lines = s.paste.matched || [];
  const unsure = lines.filter((l) => !l.sure).length;
  // Chords are placed by measuring, so only once the rows are on the page.
  useLayoutEffect(() => {
    const sung = lines.filter((l) => l.lyric);
    box.current!.querySelectorAll('.now').forEach((el, i) => layOutLyric(el, sung[i]));
  }, [lines]);
  return (
    <div data-step="3">
      <p>{unsure ? `${some(unsure, 'line needs', 'lines need')} a look. You can fix chords in the table afterwards.` : 'Every line found its match. You can move chords in the table afterwards.'}</p>
      <div className="sorted matched" id="matched" tabIndex={-1} ref={box}>
        {lines.map((l, i) => (
          <div key={i} className={l.sure ? '' : 'unsure'}>
            {l.section && <b>{l.section}</b>}
            {!l.sure && <strong>{l.heard ? 'Not sure about this one' : 'Found in one version only'}</strong>}
            {l.lyric ? <div className="now" /> : <span>{l.chords.trim() || '♪'}</span>}
            {l.heard && <small>{l.heard}</small>}
          </div>
        ))}
      </div>
    </div>
  );
}
