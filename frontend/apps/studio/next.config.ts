import path from 'node:path';
import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV === 'development';
const CSP = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:", `connect-src 'self'${dev ? ' ws:' : ''}`, "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
].join('; ');

// Published, it's plain files under /studio with no converter behind them, so the
// `*.local.ts` routes are left out. See lib/published.ts.
const published = process.env.MIKE_EKA_PUBLISH === '1';
const site = published ? process.env.SITE_BASE || '' : '';
const code = ['tsx', 'ts'];

const config: NextConfig = {
  ...(published ? { output: 'export', distDir: 'out', basePath: `${site}/studio` } : { distDir: process.env.MIKE_EKA_TEST ? '.local/test' : '.local' }), // the tests run beside the real one, and publishing builds in .next, and mustn't touch one that's running
  pageExtensions: published ? code : ['local.ts', ...code],
  // BUILD is so a page left open can tell it's an old one.
  env: { BUILD: String(Date.now()), PUBLIC: published ? '1' : '', SITE_BASE: site },
  transpilePackages: ['@mike-eka/shared'],
  turbopack: { root: path.resolve(process.cwd(), '../..') },
  images: { unoptimized: true },
  devIndicators: false,
  ...(published ? {} : { headers: async () => [{
    source: '/((?!api/).*)',
    headers: [{ key: 'Content-Security-Policy', value: CSP }, { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'no-referrer' }],
  }] }),
};

export default config;
