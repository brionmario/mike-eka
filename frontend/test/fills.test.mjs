// fills.json holds the screens and the exported movie to the same highlight:
// each is [lyric, start, end, fill speed, seconds to fill].
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { singingTime } from '@mike-eka/shared/sheet.js';

test('a line takes as long to fill as the movie says', async () => {
  const fills = JSON.parse(await readFile(new URL('fills.json', import.meta.url), 'utf8'));
  for (const [lyric, t, end, fill, seconds] of fills) assert.ok(Math.abs(singingTime({ lyric, t, fill }, end) - seconds) < 1e-6, lyric);
});
