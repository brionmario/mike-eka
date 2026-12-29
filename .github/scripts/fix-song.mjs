// Puts the words and times someone sent into the song's sheet, for a pull request.
// Everything in an issue is written by a stranger: nothing from it is run, only a
// song that's already here can change, and only its lines, not its header.
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { stats, writeSheet } from '../../frontend/apps/studio/lib/words.js';
import { PACKED } from '../../frontend/packages/shared/requests.js';
import { parseSheet } from '../../frontend/packages/shared/sheet.js';
import { readForm } from './new-song.mjs';

// The labels in .github/ISSUE_TEMPLATE/song-fix.yml.
const FIELDS = { Song: 'song', 'Words and times': 'sheet' };
const LONGEST = 200_000;
const cut = (text) => text.slice(0, 500);

export function readFix(body) {
  const form = readForm(body, FIELDS);
  const id = (form.song || '').trim();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error('This doesn’t say which song it’s for. Send it again from the studio.');
  let sheet = form.sheet || '';
  if (sheet.trim().startsWith(PACKED)) {
    try {
      sheet = inflateRawSync(Buffer.from(sheet.trim().slice(PACKED.length), 'base64url'), { maxOutputLength: LONGEST }).toString();
    } catch {
      throw new Error('The words in this issue are damaged. Send them again from the studio.');
    }
  }
  if (sheet.length > LONGEST) throw new Error('That’s too long to be the words of one song.');
  return { id, sheet };
}

export function fixedSheet(old, sheet) {
  const lines = parseSheet(sheet).all.map((l) => ({ ...l, section: cut(l.section), chords: cut(l.chords), lyric: cut(l.lyric) }));
  if (!lines.some((l) => l.lyric)) throw new Error('There are no words in this issue. Send them again from the studio.');
  const text = writeSheet(old, {}, lines);
  if (text === writeSheet(old, {}, parseSheet(old).all)) throw new Error('These words and times are the same as the ones on the site.');
  return { text, ...stats(lines) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const say = (line) => appendFile(process.env.GITHUB_OUTPUT, `${line}\n`);
  try {
    const { issue } = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const { id, sheet } = readFix(issue.body);
    const folder = `songs/${id}`;
    if ((await readFile(`${folder}/song.json`, 'utf8').catch(() => null)) === null) throw new Error('That song isn’t on the site any more.');
    const { text, words, timed } = fixedSheet(await readFile(`${folder}/words.txt`, 'utf8').catch(() => ''), sheet);
    await writeFile(`${folder}/words.txt`, text);
    await say(`id=${id}\nwords=${words}\ntimed=${timed}`);
  } catch (e) {
    const problem = String(e.message).replace(/\s+/g, ' ').slice(0, 200);
    await say(`problem=${problem}`);
    console.error(problem);
    process.exitCode = 1;
  }
}
