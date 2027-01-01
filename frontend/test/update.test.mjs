import assert from 'node:assert/strict';
import { test } from 'node:test';
import { repeatSection, updateWords } from '../apps/studio/lib/update.js';
import { newLine, readWords } from '../apps/studio/lib/words.js';

const [A, B] = ['නුවර බලන්න යනවා', 'කුරුල්ලෝ ගී ගයනවා'];
const [C, D] = ['සිහින දකින රෑට', 'මුහුද අයිනේ ගෙදර'];
const line = (t, lyric, section = '', more = {}) => newLine({ t, lyric, section, ...more });
// Intro, chorus from 42 to 54, verse from 80, chorus from 92 with 25 s after it.
const song = () => [line(0, '', 'Intro'), line(42, A, 'Chorus'), line(48, B), line(80, C, 'Verse'), line(86, D), line(92, A, 'Chorus'), line(98, B)];
const show = (lines) => lines.map((l) => `${l.section && `${l.section}:`}${{ [A]: 'a', [B]: 'b', [C]: 'c', [D]: 'd' }[l.lyric] ?? (l.lyric || '~')}${l.t ?? '?'}`).join(' ');

test('a repeated section goes where there’s room for it', () => {
  const lines = song();
  assert.equal(show(repeatSection(lines, 1, 130).lines), 'Intro:~0 Chorus:a? b? Chorus:a42 b48 Verse:c80 d86 Chorus:a92 b98', 'the long intro has room');
  assert.equal(show(repeatSection(lines, 3, 130).lines), 'Intro:~0 Chorus:a42 b48 Verse:c80 d86 Chorus:a92 b98 Chorus:a? b?', 'and so does the end');
  assert.equal(repeatSection(lines, 1, 130).from, 1);
  assert.deepEqual(lines, song(), 'the old lines are left alone, so Undo can bring them back');
  assert.equal(show(repeatSection([line(null, A, 'Chorus'), line(null, C, 'Verse')], 0).lines), 'Chorus:a? Chorus:a? Verse:c?');
});

test('words pasted again keep their times', () => {
  const twice = readWords(`Chorus\n${A}\n${B}\n\nChorus\n${A}\n${B}\n\nVerse\n${C}\n${D}\n\nChorus\n${A}\n${B}`);
  const got = updateWords(song(), twice, 130);
  assert.equal(show(got.lines), 'Intro:~0 Chorus:a? b? Chorus:a42 b48 Verse:c80 d86 Chorus:a92 b98', 'the new chorus is the first one');
  assert.deepEqual([got.kept, got.added, got.gone], [6, 2, 0]);

  // No section names in the paste, so the song's are used, and the new part gets one too.
  const plain = readWords(`${A}\n${B}\n${A}\n${B}\n${C}\n${D}\n${A}\n${B}`);
  assert.equal(show(updateWords(song(), plain, 130).lines), show(got.lines));
  assert.equal(show(updateWords(song(), readWords(`${A}\n${B}\n${C}\n${D}\n${A}\n${B}\n${A}\n${B}`), 130).lines),
    'Intro:~0 Chorus:a42 b48 Verse:c80 d86 Chorus:a92 b98 Chorus:a? b?');
});

test('a line put right, added or taken out leaves the rest alone', () => {
  const old = song().map((l) => (l.lyric === C ? { ...l, chords: 'D     A', fill: 1.25 } : l));
  const fixed = updateWords(old, readWords([A, B, `${C}යි`, 'අලුත් පේළියක් මෙතන', A, B].join('\n')), 130);
  assert.deepEqual([fixed.kept, fixed.added, fixed.gone], [5, 1, 1]);
  assert.deepEqual(fixed.lines.map((l) => l.t), [0, 42, 48, 80, null, 92, 98]);
  const { lyric, chords, fill, section } = fixed.lines[3];
  assert.deepEqual([lyric, chords.split(/\s+/), fill, section], [`${C}යි`, ['D', 'A'], 1.25, 'Verse']);
  assert.equal(updateWords(song(), readWords(`${A}\n${B}\n${C}\n${D}\n${A}\n${B}`), 130).added, 0);
  assert.equal(updateWords(song(), readWords(`Intro\nD  A\nG  D\n${A}\n${B}\n${C}\n${D}\n${A}\n${B}`), 130).lines[0].chords, 'D  A', 'one intro, with the new chords');
});

test('another song, a bit of this one, or other letters can’t update it', () => {
  assert.equal(updateWords(song(), readWords('පාට පාට සමනල්ලු\nගස් උඩ වඳුරෝ')), null);
  assert.equal(updateWords(song(), readWords(`${C}\n${D}`)), null);
  assert.equal(updateWords(song(), readWords('nuwara balanna yanawa\nkurullo gee gayanawa\nsihina dakina rata\nmuhuda ayine gedara')), null);
  assert.equal(updateWords([line(0, '', 'Intro')], readWords(A)), null);
});
