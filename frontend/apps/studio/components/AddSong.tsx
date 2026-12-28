'use client';

import { checkDraft, chooseFile, closeAdd, readDraft, sendSong, typeAdd } from '@/lib/adding';
import { s } from '@/lib/state';
import { Dialog } from './bits';

type Field = 'title' | 'artist' | 'cover' | 'link' | 'words' | 'chords';

export function AddSong() {
  const { add, draft } = s;
  const fresh = !s.forSong;
  const text = (key: Field) => ({ value: add[key], onChange: (e: { target: { value: string } }) => typeAdd({ [key]: e.target.value }) });
  const tick = (key: 'keep' | 'best') => ({ type: 'checkbox', checked: add[key], onChange: (e: { target: { checked: boolean } }) => typeAdd({ [key]: e.target.checked }) });
  const area = { rows: 6, wrap: 'off', spellCheck: false };

  return (
    <Dialog id="add-box" className={fresh ? 'wide' : ''} aria-labelledby="add-title" open={s.adding} onClose={closeAdd}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (!s.sending) sendSong(); }}>
        <h2 id="add-title">{fresh ? 'Add a song' : `Add a track to ${s.title}`}</h2>
        {s.newer && (
          <div className="newer" role="status"><span>There’s a newer version of the Studio. What you’ve typed here will still be here, but a chosen file has to be chosen again.</span>
            <button className="b" type="button" onClick={() => location.reload()}>Reload to update</button></div>
        )}
        <div className="add-parts">
          <div className="add-song">
            <fieldset className="either"><legend className="sr">Where is the song?</legend>
              {([['file', 'File on this Mac'], ['link', 'YouTube link']] as const).map(([value, label]) => (
                <label key={value}><input type="radio" name="from" value={value} checked={add.from === value} onChange={() => typeAdd({ from: value })} /><span>{label}</span></label>
              ))}
            </fieldset>
            <label className="drop" hidden={add.from === 'link'}>
              <input type="file" id="file" className="sr" accept="audio/*,video/mp4,video/quicktime,video/webm,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.aif,.aiff" onChange={(e) => { chooseFile(e.target.files?.[0]); e.target.value = ''; }} />
              <span>{s.file?.name || (s.wantedFile ? `Choose ${s.wantedFile} again` : 'Drop a song here, or choose a file')}</span>
            </label>
            <div id="from-link" hidden={add.from !== 'link'}>
              <label>YouTube link<input id="link" inputMode="url" autoComplete="off" placeholder="Paste a YouTube link" aria-describedby="rights" {...text('link')} /></label>
              <p className="tip" id="rights">Only use songs you have permission to convert.</p>
            </div>
            {fresh && (
              <>
                <label>Title<input id="new-title" maxLength={120} autoComplete="off" {...text('title')} /></label>
                {draft.titles.length > 0 && (
                  <div className="buttons" id="titles">
                    {draft.titles.map((t) => <button key={t} type="button" className="b" onClick={() => { s.add.title = t; readDraft(); document.getElementById('new-title')!.focus(); }}>Use “{t}” as the title</button>)}
                  </div>
                )}
                <label>Original singer<input maxLength={120} autoComplete="off" {...text('artist')} /></label>
                <label>Cover artist <small>(if someone else sings it)</small><input maxLength={120} autoComplete="off" {...text('cover')} /></label>
              </>
            )}
            <label className="tick"><input {...tick('keep')} />It’s already a karaoke track, so leave the sound alone</label>
            <label className="tick"><input {...tick('best')} disabled={add.keep} />Take longer for a cleaner result</label>
          </div>
          {fresh && (
            <fieldset className="add-words">
              <legend>Words and chords <small>(optional)</small></legend>
              <label>Words<textarea id="new-words" {...area} placeholder="Sinhala words, or a chord sheet" {...text('words')} /></label>
              <label>Chord sheet<textarea id="new-chords" {...area} placeholder="Chords above the words, in English letters" {...text('chords')} /></label>
              <div className="read"><p className={draft.any && draft.problem ? 'odd' : ''} aria-live="polite">{draft.said}</p>{draft.any && <button className="b" type="button" onClick={checkDraft}>Check the lines</button>}</div>
            </fieldset>
          )}
        </div>
        {s.problem && <p className="problem" role="alert">{s.problem}</p>}
        <div className="buttons end"><button className="b" type="button" onClick={closeAdd}>Cancel</button><button className="b main" type="submit" disabled={s.sending}>{add.keep ? 'Add track' : 'Remove vocals'}</button></div>
      </form>
    </Dialog>
  );
}
