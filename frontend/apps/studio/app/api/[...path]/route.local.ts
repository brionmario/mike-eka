// Hands /api/ on to the converter (backend/), which only answers its own
// address. So the checks it makes on who is asking are made here first.
import { request, type IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeStream } from 'node:stream/web';

export const dynamic = 'force-dynamic';

const no = (error: string, status: number) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
const PASS = ['content-type', 'content-length', 'range'];

// Checking Host stops a website pointing its own name at this computer.
// Checking Origin stops one posting here from the browser.
function allowed(req: Request) {
  const host = req.headers.get('host') || '';
  const origin = req.headers.get('origin');
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
    && (origin === `http://${host}` || (origin === null && req.method === 'GET'))
    && [null, 'same-origin', 'none'].includes(req.headers.get('sec-fetch-site'));
}

async function handOn(req: Request) {
  if (!allowed(req)) return no('Only the studio page can do that.', 403);
  const to = process.env.CONVERTER_URL;
  if (!to) return no('The studio’s converter isn’t running.', 502);
  const { pathname, search } = new URL(req.url);
  const headers: Record<string, string> = req.method === 'GET' ? {} : { origin: to };
  for (const key of PASS) {
    const value = req.headers.get(key);
    if (value) headers[key] = value;
  }
  try {
    const res = await new Promise<IncomingMessage>((resolve, reject) => {
      const ask = request(to + pathname + search, { method: req.method, headers, signal: req.signal }, resolve).on('error', reject);
      if (req.body) Readable.fromWeb(req.body as NodeStream).on('error', (e) => ask.destroy(e)).pipe(ask);
      else ask.end();
    });
    const back = new Headers();
    for (const [key, value] of Object.entries(res.headers)) if (value && !['connection', 'transfer-encoding', 'server', 'date'].includes(key)) back.set(key, String(value));
    return new Response(Readable.toWeb(res) as ReadableStream, { status: res.statusCode, headers: back });
  } catch {
    return no('The studio isn’t answering. Start it again from the terminal, then try once more.', 502);
  }
}

export { handOn as GET, handOn as POST };
