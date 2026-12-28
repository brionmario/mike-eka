import path from 'node:path';
import type { NextConfig } from 'next';

// Published, it's plain files with none of the local parts: `*.local.ts` routes
// (your own songs) and the Studio button exist only when it runs on this computer.
const published = process.env.MIKE_EKA_PUBLISH === '1';
const code = ['tsx', 'ts'];

const config: NextConfig = {
  ...(published ? { output: 'export', distDir: 'out', basePath: process.env.SITE_BASE || '' } : {}),
  pageExtensions: published ? code : ['local.ts', ...code],
  env: { STUDIO_URL: published ? '' : process.env.STUDIO_URL || 'http://localhost:4174' },
  transpilePackages: ['@mike-eka/shared'],
  turbopack: { root: path.resolve(process.cwd(), '../..') },
  images: { unoptimized: true },
  devIndicators: false,
};

export default config;
