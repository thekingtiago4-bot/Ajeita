import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
];

/**
 * PAGES_BASE (e.g. "/Ajeita") builds a static export for GitHub Pages (DEC-030).
 * Static hosting cannot send headers, so they only apply to the server build.
 */
const pagesBase = process.env.PAGES_BASE;

const config: NextConfig = pagesBase
  ? {
      reactStrictMode: true,
      output: 'export',
      basePath: pagesBase,
      trailingSlash: true,
      images: { unoptimized: true },
      env: { NEXT_PUBLIC_BASE_PATH: pagesBase },
    }
  : {
      reactStrictMode: true,
      poweredByHeader: false,
      env: { NEXT_PUBLIC_BASE_PATH: '' },
      headers: () => Promise.resolve([{ source: '/:path*', headers: securityHeaders }]),
    };

export default config;
