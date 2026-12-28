import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { mySongs, refuse } from '@/lib/local';

export const dynamic = 'force-dynamic';

const TYPES: Record<string, string> = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.ogg': 'audio/ogg' };

export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const no = refuse(req);
  if (no) return no;
  const { file } = await params;
  // Only a song's own track can be asked for, never a path.
  const from = (await mySongs()).find((x) => x.audio === `tracks/${file}`)?.file;
  if (!from) return new Response('Not found', { status: 404 });
  const { size } = await stat(/* turbopackIgnore: true */ from);
  const headers: Record<string, string> = {
    'Content-Type': TYPES[path.extname(from).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store',
  };
  // Seeking needs parts of the file.
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') || '');
  const part = !!range && Number(range[1]) < size;
  const start = part ? Number(range[1]) : 0;
  const end = part && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  headers['Content-Length'] = String(end - start + 1);
  if (part) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  const body = Readable.toWeb(createReadStream(/* turbopackIgnore: true */ from, { start, end })) as ReadableStream;
  return new Response(body, { status: part ? 206 : 200, headers });
}
