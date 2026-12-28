// Forgiving search: Sinhala as typed, English spelled more than one way
// ("hithe" / "hite", "wasana" / "vasana").

export function fold(text) {
  return text
    .normalize('NFC')
    .replace(/[\u200c\u200d]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/([a-z])h/g, '$1')
    .replace(/w/g, 'v')
    .replace(/([a-z])\1+/g, '$1')
    .trim();
}

export function matches(song, query) {
  const hay = fold([song.title, song.titleEn, song.artist, song.cover].join(' '));
  return fold(query).split(' ').every((word) => hay.includes(word));
}
