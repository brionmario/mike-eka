'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { layOutLyric } from '@mike-eka/shared/stage.js';
import { closePaste, pasteNext, pasteStep, pastedLines, setKind } from '@/lib/adding';
import { draw, s, some, type How } from '@/lib/state';
import { canBe, stats } from '@/lib/words.js';
import { Dialog } from './bits';

const KINDS: Record<string, string> = { words: 'Words', chords: 'Chords', section: 'Section', skip: 'Leave out' };

export function PasteWords() {
  const p = s.paste;
  const { step, adding, matched, how } = p;
  const { words } = stats(s.lines);
  const busy = !adding && words > 0;
  const next = adding ? (step === 2 && matched ? 'Next' : 'Done')
    : step === 1 || (step === 2 && busy && how === 'match') ? 'Next'
      : step === 2 && busy && how === 'replace' ? 'Replace words' : 'Use these lines';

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
          <label>Copy the words from any page, with or without chords. You can check them next.
            <textarea id="paste-text" rows={14} spellCheck={false} value={p.text} onChange={(e) => { p.text = e.target.value; draw(); }} /></label>
        )}
        {step === 2 && (
          <div data-step="2">
            <p aria-live="polite">{p.said}</p>
            <Sorted />
            {busy && (
              <fieldset id="paste-how"><legend>This song already has words</legend>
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

function Sorted() {
  const lists = s.paste.lists.filter((l) => l.items.length);
  return (
    <div className="sorted" id="sorted" tabIndex={-1}>
      {lists.flatMap((list, n) => [
        lists.length > 1 && <h3 key={`name-${n}`}>{list.name}</h3>,
        ...list.items.map((item, i) => (
          <div key={`${n}-${i}`} className={`is-${item.kind}`}>
            <select aria-label={`Line ${i + 1} is`} value={item.kind} onChange={(e) => setKind(list, item, e.target.value)}>
              {(item.t === null ? canBe(item.text) : ['words', 'skip']).map((k: string) => <option key={k} value={k}>{KINDS[k]}</option>)}
            </select>
            <span>{item.text}</span>
          </div>
        )),
      ])}
    </div>
  );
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
