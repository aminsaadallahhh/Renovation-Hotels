import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  // PGlite (local embedded Postgres) must not be bundled.
  serverExternalPackages: ['@electric-sql/pglite'],
  // Files read from disk at runtime must be shipped with the server functions (Vercel only bundles what it detects).
  outputFileTracingIncludes: {
    '/parametres': ['./google-sheet/Code.gs'],
  },
  experimental: {
    // Photos (15 MB) and Excel files go through Server Actions / route handlers.
    serverActions: { bodySizeLimit: '16mb' },
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
