// The line-up of singers, and the playlist. A playlist entry is { n, song, who: [names] }.

export const EVERYONE = 'Everyone';

// The singers are remembered in this browser for this long after they last changed.
export const SINGER_HOURS = 12;

export const singersExpireAt = (now = Date.now()) => now + SINGER_HOURS * 60 * 60 * 1000;

// Who a song is for before anyone chooses: everyone, unless there are singers to pick from.
export const startingPick = (singers) => (singers.length ? [] : [EVERYONE]);

// Take turns: nobody gets a second song until everyone waiting has had a first.
export function takeTurns(queue, current) {
  const had = {};
  for (const name of current ? current.who : []) had[name] = 1;
  return queue
    .map((entry, i) => {
      const round = Math.max(...entry.who.map((name) => had[name] || 0));
      for (const name of entry.who) had[name] = (had[name] || 0) + 1;
      return { entry, i, round };
    })
    .sort((a, b) => a.round - b.round || a.i - b.i)
    .map((x) => x.entry);
}

export function names(who) {
  return who.length > 2 ? `${who.slice(0, -1).join(', ')} & ${who.at(-1)}` : who.join(' & ');
}
