// Song requests live as GitHub issues, so the site itself stays static.

const YT = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})(?![\w-])/;

export function youtubeId(link) {
  const m = YT.exec((link || '').trim());
  return m ? m[1] : null;
}

// GitHub refuses very long links, and signing in on the way makes them longer.
// One Sinhala letter takes nine characters in a link, so whole songs often don't fit.
const LONGEST_LINK = 6000;

// The keys are the field ids in .github/ISSUE_TEMPLATE/song-request.yml. `singer` is
// the original artist. `paste` names the fields that were too long for the link.
export function issueLink(repo, { link, song, singer, cover, lyrics, chords }) {
  const q = new URLSearchParams({
    template: 'song-request.yml',
    title: `Song: ${song.trim()}`,
    youtube: `https://www.youtube.com/watch?v=${youtubeId(link)}`,
    song: song.trim(),
  });
  const url = () => `https://github.com/${repo}/issues/new?${q}`;
  const paste = [];
  for (const [key, value] of Object.entries({ singer, cover, lyrics, chords })) {
    // Spaces at the start of a chord line place its chords, so only the end is trimmed.
    const text = (value || '').replace(/^(?:[ \t]*\r?\n)+/, '').trimEnd();
    if (!text) continue;
    q.set(key, text);
    if (url().length > LONGEST_LINK) {
      q.delete(key);
      paste.push(key);
    }
  }
  return { url: url(), paste };
}

// The words and times of a song, sent back from the public studio. The keys are the
// field ids in .github/ISSUE_TEMPLATE/song-fix.yml. A sheet too long for a link goes
// in it packed. If that's too long as well, `paste` is the sheet, to paste on GitHub.
export async function fixLink(repo, { id, title, sheet }) {
  const link = (text) => `https://github.com/${repo}/issues/new?${new URLSearchParams({
    template: 'song-fix.yml', title: `Fix: ${title}`, song: id, ...(text && { sheet: text }),
  })}`;
  if (link(sheet).length <= LONGEST_LINK) return { url: link(sheet), paste: '' };
  const packed = await packSheet(sheet).catch(() => null); // an old browser can't
  if (packed && link(packed).length <= LONGEST_LINK) return { url: link(packed), paste: '' };
  return { url: link(''), paste: sheet };
}

export const PACKED = 'packed:';
export async function packSheet(text) {
  const small = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(small).arrayBuffer());
  return PACKED + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

const STAGES = ['Waiting for a maintainer', 'Making the track', 'Checking words and timing'];

export function toRequest(issue) {
  const labels = issue.labels.map((l) => (typeof l === 'string' ? l : l.name));
  const stage = labels.includes('needs-words') ? 2 : labels.includes('accepted') ? 1 : 0;
  return {
    title: issue.title.replace(/^song:\s*/i, '').trim() || 'Untitled song',
    url: issue.html_url,
    stage,
    status: STAGES[stage],
  };
}

export async function openRequests(repo) {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/issues?labels=song-request&state=open&per_page=30`,
    { headers: { Accept: 'application/vnd.github+json' } },
  );
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return (await res.json()).filter((i) => !i.pull_request).map(toRequest);
}
