import path from 'node:path';
import type { NextConfig } from 'next';

const dev = process.env.NODE_ENV === 'development';
const CSP = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:", `connect-src 'self'${dev ? ' ws:' : ''}`, "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  env: { BUILD: String(Date.now()) }, // so a page left open can tell it's an old one
  transpilePackages: ['@mike-eka/shared'],
  turbopack: { root: path.resolve(process.cwd(), '../..') },
  images: { unoptimized: true },
  devIndicators: false,
  headers: async () => [{
    source: '/((?!api/).*)',
    headers: [{ key: 'Content-Security-Policy', value: CSP }, { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'no-referrer' }],
  }],
};

export default config;
