import path from 'node:path';
import type { NextConfig } from 'next';

// Published, it's plain files with none of the local parts: `*.local.ts` routes
// (your own songs) exist only when it runs on this computer. The studio is then
// the public one, in a folder of the same site.
const published = process.env.MIKE_EKA_PUBLISH === '1';
const code = ['tsx', 'ts'];

const config: NextConfig = {
  ...(published ? { output: 'export', distDir: 'out', basePath: process.env.SITE_BASE || '' } : { distDir: process.env.MIKE_EKA_TEST ? '.local/test' : '.local' }), // the tests run beside the real one, and publishing builds in .next, and mustn't touch one that's running
  pageExtensions: published ? code : ['local.ts', ...code],
  env: { STUDIO_URL: published ? `${process.env.SITE_BASE || ''}/studio/` : process.env.STUDIO_URL || 'http://localhost:4174' },
  transpilePackages: ['@mike-eka/shared'],
  turbopack: { root: path.resolve(process.cwd(), '../..') },
  images: { unoptimized: true },
  devIndicators: false,
};

export default config;
