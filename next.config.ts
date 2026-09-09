import type { NextConfig } from 'next';

/**
 * Headers that harden the app without changing what it claims about trust.
 *
 * The room code is still the only door, and a participant can still read their
 * own page. These stop somebody else's page from framing this one, from
 * reading the room code out of a referrer, or from asking the browser for a
 * camera on this origin.
 */
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
