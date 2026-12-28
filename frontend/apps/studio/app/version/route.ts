export const dynamic = 'force-dynamic';

export const GET = () => Response.json({ version: process.env.BUILD }, { headers: { 'Cache-Control': 'no-store' } });
