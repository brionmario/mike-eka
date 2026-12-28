import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { timedLines } from '@mike-eka/shared/sheet.js';
import { upNext } from '@mike-eka/shared/upnext.js';

const { songs } = JSON.parse(await readFile(new URL('up-next.json', import.meta.url), 'utf8'));
const says = (c) => c && `${[c.big ? 'BIG' : 'small', c.name, c.left && `in ${c.left}`, '.'.repeat(c.dots)].filter(Boolean).join(' ')}: ${c.lyric}`;

for (const { name, lines: raw, cues } of songs) {
  test(`up next: ${name}`, () => {
    const lines = timedLines(raw.map(([t, section, lyric]) => ({ t, section, lyric, chords: '' })));
    // In any order, as when someone skips about in the song.
    for (const [t, shown] of [...cues, ...cues.toReversed()]) assert.equal(says(upNext(lines, t)), shown, `at ${t}`);
  });
}
