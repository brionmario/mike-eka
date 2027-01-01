import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSheet } from '@mike-eka/shared/sheet.js';
import { upNext } from '@mike-eka/shared/upnext.js';
import { addSection, firstPlace, moveLine, moveSection, sectionAt, sectionsOf } from '../apps/studio/lib/sections.js';
import { newLine, outOfOrder, writeSheet } from '../apps/studio/lib/words.js';

// "Verse:a1,b2" is a section with line a at 1 s and line b at 2 s. No number,
// no time. "~" is a line of chords only.
const song = (text) => text.split(' ').flatMap((part) => {
  const [name, lines] = part.split(':');
  return lines.split(',').map((l, i) => {
    const [, lyric, t] = l.match(/^([a-z~]+)([\d.]*)$/);
    return newLine({ section: i ? '' : name, lyric: lyric === '~' ? '' : lyric, chords: lyric === '~' ? 'D  A' : '', t: t ? Number(t) : null });
  });
});
const show = (lines) => sectionsOf(lines).map((x) => `${x.name}:${lines.slice(x.from, x.to).map((l) => (l.lyric || '~') + (l.t ?? '')).join(',')}`).join(' ');
const move = (text, k, to) => {
  const lines = song(text);
  const before = structuredClone(lines);
  const made = moveSection(lines, k, to);
  assert.deepEqual(lines, before, 'the old lines are left alone, so Undo can bring them back');
  return made && [show(made.lines), made.lost, made.from];
};

test('sections run from a name to the next one', () => {
  const lines = song(':a,b Verse:c,d Chorus:~');
  assert.deepEqual(sectionsOf(lines), [{ name: '', from: 0, to: 2 }, { name: 'Verse', from: 2, to: 4 }, { name: 'Chorus', from: 4, to: 5 }]);
  assert.deepEqual([0, 1, 3, 4].map((i) => sectionAt(sectionsOf(lines), i)), [0, 0, 1, 2]);
  assert.deepEqual(sectionsOf([]), []);
  assert.equal(firstPlace([]), 0);
});

test('untimed sections move anywhere: first, last and middle', () => {
  assert.deepEqual(move('A:a,b B:c C:d,e', 0, 2), ['B:c C:d,e A:a,b', 0, 3]);
  assert.deepEqual(move('A:a,b B:c C:d,e', 2, 0), ['C:d,e A:a,b B:c', 0, 0]);
  assert.deepEqual(move('A:a,b B:c C:d,e', 1, 2), ['A:a,b C:d,e B:c', 0, 4]);
  assert.deepEqual(move('A:a,b B:c C:d,e', 1, 0), ['B:c A:a,b C:d,e', 0, 0]);
});

test('only the moved section loses its times, and only if they no longer fit', () => {
  assert.deepEqual(move('A:a1,b2 B:c3 C:d4,e5', 0, 1), ['B:c3 A:a,b C:d4,e5', 2, 1]);
  assert.deepEqual(move('A:a1,b2 B:c3 C:d4,e5', 2, 0), ['C:d,e A:a1,b2 B:c3', 2, 0]);
  assert.deepEqual(move('A:a1,b2 B:c,d C:d4', 0, 1), ['B:c,d A:a1,b2 C:d4', 0, 2], 'past an untimed section');
  assert.deepEqual(move('A:a1 B:c9 C:d4', 1, 2), ['A:a1 C:d4 B:c9', 0, 2], 'into the place its times belong');
  assert.deepEqual(move('A:a1 B:c,d C:e4', 1, 0), ['B:c,d A:a1 C:e4', 0, 0], 'nothing to lose');
});

test('a partly timed section', () => {
  assert.deepEqual(move('A:a1,b B:c3', 0, 1), ['B:c3 A:a,b', 1, 1]);
  assert.deepEqual(move('A:a,b2 B:c,d C:e4', 0, 1), ['B:c,d A:a,b2 C:e4', 0, 2]);
});

test('the same name twice, and sections with only chords', () => {
  assert.deepEqual(move('Chorus:a Verse:b Chorus:c,d', 2, 1), ['Chorus:a Chorus:c,d Verse:b', 0, 1]);
  assert.deepEqual(move('Chorus:a Solo:~,~ Verse:b', 1, 2), ['Chorus:a Verse:b Solo:~,~', 0, 2]);
});

test('lines with no section name stay first', () => {
  assert.equal(move(':a,b A:c B:d', 0, 1), null);
  assert.equal(move(':a,b A:c B:d', 1, 0), null);
  assert.deepEqual(move(':a,b A:c B:d', 2, 1), [':a,b B:d A:c', 0, 2]);
  assert.equal(move('A:a B:b', 1, 2), null);
  assert.equal(move('A:a B:b', 0, -1), null);
  assert.equal(move('A:a B:b', 1, 1), null);
});

test('a move survives saving, and the players follow it', () => {
  const made = moveSection(song('A:a1,b2 B:c3 C:d4,e5'), 0, 1).lines;
  const { all, lines } = parseSheet(writeSheet('title: x\n---\n', { title: 'x' }, made));
  assert.equal(show(all), 'B:c3 A:a,b C:d4,e5');
  assert.equal(show(lines), 'B:c3 C:d4,e5', 'untimed lines wait their turn');
  assert.equal(upNext(lines, 3).lyric, 'a', 'and Up next follows the new order');
});

test('a section is named even if its first line has no time yet', () => {
  assert.equal(show(parseSheet(writeSheet('', {}, song('A:a1 B:b,c3,d4 C:e D:f6'))).lines), 'A:a1 B:c3,d4 D:f6');
});

const add = (text, i, name) => {
  const lines = text ? song(text) : [];
  const before = structuredClone(lines);
  const made = addSection(lines, i, name);
  assert.deepEqual(lines, before, 'the old lines are left alone, so Undo can bring them back');
  return made && [show(made.lines), made.at, made.added];
};

test('a verse or chorus starts at the chosen line', () => {
  assert.deepEqual(add(':a1,b2,c3', 1, 'Chorus'), [':a1 Chorus:b2,c3', 1, false], 'and keeps its times');
  assert.deepEqual(add('Verse:a,b', 0, 'Chorus'), ['Chorus:a,b', 0, false], 'a named one is renamed');
  assert.equal(add('Verse:a,b', 0, 'Verse'), null);
  assert.deepEqual(add('', 0, 'Verse'), ['Verse:~', 0, true], 'with no lines yet, it gets one');
});

test('an intro or solo gets a line of its own', () => {
  assert.deepEqual(add('Verse:a1,b2', 1, 'Intro'), ['Intro:~ Verse:a1,b2', 0, true], 'an intro goes on top');
  assert.deepEqual(add('Verse:a1,b2 Chorus:c3', 1, 'Solo'), ['Verse:a1,b2 Solo:~ Chorus:c3', 2, true]);
  assert.deepEqual(add('', 0, 'Outro'), ['Outro:~', 0, true]);
});

const moveOne = (text, i, k, at) => {
  const lines = song(text);
  const before = structuredClone(lines);
  const made = moveLine(lines, i, k, at);
  assert.deepEqual(lines, before, 'the old lines are left alone, so Undo can bring them back');
  return made && [show(made.lines), made.lost, made.at];
};

test('a line moves within its section and into others', () => {
  assert.deepEqual(moveOne('A:a,b,c B:d', 2, 0, 1), ['A:a,c,b B:d', 0, 1]);
  assert.deepEqual(moveOne('A:a,b B:c,d', 1, 1, 0), ['A:a B:b,c,d', 0, 1], 'under the heading, it starts that section');
  assert.deepEqual(moveOne('A:a,b B:c,d', 2, 0, 2), ['A:a,b,c B:d', 0, 2], 'over the heading, it ends the one before');
  assert.deepEqual(moveOne(':a,b,c', 0, 0, 2), [':b,c,a', 0, 2], 'with no sections at all');
});

test('a section keeps its name when its first line leaves', () => {
  assert.deepEqual(moveOne('A:a,b B:c', 0, 0, 1), ['A:b,a B:c', 0, 1]);
  assert.deepEqual(moveOne('A:a,b B:c', 0, 1, 1), ['A:b B:c,a', 0, 2]);
  assert.deepEqual(moveOne('A:a,b B:c', 1, 0, 0), ['A:b,a B:c', 0, 0]);
});

test('the only line of a section takes the name with it', () => {
  assert.deepEqual(moveOne('A:a,b Break:~ B:c,d', 2, 2, 1), ['A:a,b B:c Break:~,d', 0, 3]);
  assert.deepEqual(moveOne('A:a,b Break:~ B:c', 2, 0, 0), ['Break:~ A:a,b B:c', 0, 0]);
  assert.equal(moveOne('A:a Break:~ B:c', 1, 0, 1), null, 'already there');
  assert.equal(moveOne('A:a Break:~ B:c', 1, 2, 0), null, 'already there');
  assert.deepEqual(moveOne(':a A:b', 0, 1, 1), ['A:b,a', 0, 1], 'an unnamed section just goes');
});

test('a moved line keeps its time only where it still fits', () => {
  assert.deepEqual(moveOne('A:a1,b2,c3', 0, 0, 2), ['A:b2,c3,a', 1, 2]);
  assert.deepEqual(moveOne('A:a1,b,c3', 0, 0, 1), ['A:b,a1,c3', 0, 1]);
  assert.deepEqual(moveOne('A:a1,b9 B:c3', 1, 1, 1), ['A:a1 B:c3,b9', 0, 2]);
  assert.equal(moveOne('A:a,b', 1, 0, 1), null);
  assert.equal(moveOne('A:a,b', 5, 0, 1), null);
  assert.equal(moveOne('A:a,b', 0, 3, 0), null);
});

test('any row of moves keeps every line in its section and the rest in time', () => {
  let seed = 5;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let round = 0; round < 400; round++) {
    let n = 0;
    const text = Array.from({ length: 2 + rnd(5) }, (_, i) => `${i || rnd(3) ? 'ABC'[rnd(3)] : ''}:${Array.from({ length: 1 + rnd(4) }, () => `l${rnd(4) ? ++n : ''}`).join(',')}`).join(' ');
    let lines = song(text).map((l, id) => ({ ...l, lyric: `w${id}` }));
    const groups = (list) => sectionsOf(list).map((x) => list.slice(x.from, x.to).map((l) => l.lyric).join()).sort();
    const was = groups(lines);
    for (let i = 0; i < 6; i++) {
      const old = new Map(lines.map((l) => [l.lyric, l.t]));
      const made = moveSection(lines, rnd(7), rnd(7));
      if (!made) continue;
      lines = made.lines;
      assert.deepEqual(groups(lines), was);
      assert.ok(lines.every((_, j) => !outOfOrder(lines, j)), text);
      assert.equal(lines.filter((l) => l.t !== old.get(l.lyric)).length, made.lost);
    }
  }
});
