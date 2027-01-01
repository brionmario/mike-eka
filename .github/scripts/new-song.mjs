// Turns an accepted song request into the files for its pull request.
// Everything in an issue is written by a stranger, so nothing from it is run,
// and only the plain letters of the name reach a file name.
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { keepMarks, makeLines, readBoth, sortText, writeSheet } from '../../frontend/apps/studio/lib/words.js';
import { youtubeId } from '../../frontend/packages/shared/requests.js';

// The labels in .github/ISSUE_TEMPLATE/song-request.yml.
const FIELDS = {
  'YouTube link': 'youtube', 'Song name': 'song', 'Original artist': 'singer', 'Cover artist': 'cover', Lyrics: 'lyrics', Chords: 'chords',
};

export function readForm(body, fields = FIELDS) {
  const form = {};
  let key = '';
  for (const line of (body || '').replace(/\r\n?/g, '\n').split('\n')) {
    const field = fields[/^### (.+?)\s*$/.exec(line)?.[1]];
    if (field && !(field in form)) {
      key = field;
      form[key] = '';
    } else if (key) form[key] += `${line}\n`;
  }
  for (const [k, value] of Object.entries(form)) {
    // Long answers come back in a code block. Spaces before a chord place it, so they stay.
    const text = value.replace(/^\s*\n/, '').replace(/^`{3,}\w*\n([\s\S]*?)\n?`{3,}\s*$/, '$1').trimEnd();
    form[k] = text.trim() === '_No response_' ? '' : text;
  }
  return form;
}

const oneLine = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 120);

export function songFiles(number, form) {
  const video = youtubeId(form.youtube);
  if (!video) throw new Error('The YouTube link in this request doesn’t work. Edit the issue, then add the label again.');
  const title = oneLine(form.song);
  if (!title) throw new Error('This request has no song name. Edit the issue, then add the label again.');
  const artist = oneLine(form.singer);
  const cover = oneLine(form.cover);
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '') || 'song';
  const id = `${slug}-${Number(number)}`;
  const info = {
    [/[\u0d80-\u0dff]/.test(title) ? 'title' : 'titleEn']: title,
    artist,
    ...(cover && { cover }),
    youtube: `https://www.youtube.com/watch?v=${video}`,
    tags: [],
    permission: '',
  };
  const read = (text) => makeLines(sortText(text || '', title));
  const { lines } = readBoth(read(form.lyrics), read(form.chords));
  const head = `title: ${title}\nartist: ${artist}\n${cover ? `cover: ${cover}\n` : ''}background: mike-eka.png\n---\n`;
  return {
    id,
    title,
    files: {
      [`songs/${id}/song.json`]: `${JSON.stringify(info, null, 2)}\n`,
      [`songs/${id}/words.txt`]: writeSheet(head, {}, keepMarks(lines)),
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { issue } = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const { id, title, files } = songFiles(issue.number, readForm(issue.body));
    for (const [file, text] of Object.entries(files)) {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, text);
    }
    await appendFile(process.env.GITHUB_OUTPUT, `id=${id}\ntitle=${title}\n`);
  } catch (e) {
    await appendFile(process.env.GITHUB_OUTPUT, `problem=${oneLine(e.message)}\n`);
    console.error(e.message);
    process.exitCode = 1;
  }
}
