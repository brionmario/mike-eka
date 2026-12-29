'use client';

import { useRef, useState } from 'react';
import { draw, s } from '@/lib/state';
import { Dialog } from './bits';

// Changes made in the public studio go to GitHub as an issue, for someone to check.
export function SendFix() {
  const box = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState('');
  const close = () => { s.fix = null; setCopied(''); draw(); };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.fix!.paste);
      setCopied('Copied');
    } catch {
      box.current!.focus();
      box.current!.select();
      setCopied('Selected. Copy it now');
    }
  };
  return (
    <Dialog id="send-box" aria-labelledby="send-title" aria-describedby="send-text" open={!!s.fix} onClose={close}>
      <h2 id="send-title">Send your changes</h2>
      <p id="send-text">{s.fix?.paste
        ? 'These words are too long to fill in for you. Copy them, then paste them in the “Words and times” box on GitHub.'
        : 'GitHub opens with your words and times filled in. If they look like a long code, that’s fine.'}</p>
      {s.fix?.paste && <><textarea ref={box} rows={5} readOnly wrap="off" aria-label="Your words and times" value={s.fix.paste} />
        <button className="b" type="button" onClick={copy}>{copied || 'Copy the words'}</button></>}
      <p>Sign in there and press Create. That opens a pull request with your changes, and someone checks it before they go on the site. Until then they’re saved in this browser.</p>
      <div className="buttons end">
        <button className="b" type="button" onClick={close}>Close</button>
        <a className="b main" href={s.fix?.url} target="_blank" rel="noopener">Continue on GitHub</a>
      </div>
    </Dialog>
  );
}
