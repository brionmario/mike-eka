// Your own songs, read fresh each time. Only used when the site runs on this
// computer: nothing here is in the published site.
import path from 'node:path';
import { collectSongs } from '@mike-eka/shared/songs.mjs';
import type { Song } from './party';

const ROOT = process.env.MIKE_EKA_ROOT || path.resolve(/* turbopackIgnore: true */ process.cwd(), '../../..');

export const mySongs = async () => (await collectSongs(ROOT, { mine: true })).songs as unknown as (Song & { file: string })[];

// Your songs are only for this computer, whatever name a website gives it.
export const refuse = (req: Request) => (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.get('host') || '')
  ? null : new Response('Not allowed', { status: 403 }));
