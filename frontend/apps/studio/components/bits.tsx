'use client';

import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { focusTable, s } from '@/lib/state';

export const Glyph = ({ box, path, line }: { box: string; path: string; line?: boolean }) => (
  <svg viewBox={box} aria-hidden="true"><path className={line ? 'line' : undefined} d={path} /></svg>
);

// Mouse clicks hand the keyboard back to the lines, so Space and Enter keep
// meaning "play" and "now". Someone tabbing to a button stays on it.
export const press = (fn: () => void) => (e: MouseEvent) => {
  fn();
  if (e.detail && s.open) focusTable();
};

export function Dialog({ open, onClose, children, ...rest }: { open: boolean; onClose: () => void; children: ReactNode; id: string; className?: string; 'aria-labelledby': string; 'aria-describedby'?: string }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !box.current!.open) box.current!.showModal();
    else if (!open && box.current!.open) box.current!.close();
  }, [open]);
  return <dialog ref={box} onClose={(e) => { if (e.target === box.current && open) onClose(); }} {...rest}>{children}</dialog>;
}
