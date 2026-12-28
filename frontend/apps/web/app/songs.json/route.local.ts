import { mySongs, refuse } from '@/lib/local';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const no = refuse(req);
  if (no) return no;
  const songs = (await mySongs()).map(({ file, ...x }) => x);
  return Response.json({ repo: process.env.GITHUB_REPOSITORY || '', songs }, { headers: { 'Cache-Control': 'no-store' } });
}
