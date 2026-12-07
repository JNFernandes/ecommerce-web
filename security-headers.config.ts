/**
 * Security headers of the delivered app (research R16, docs/security-headers.md). `vite preview`
 * sends them, so the end-to-end tests and Lighthouse run under the real policy: an inline script or
 * style in a chunk breaks them and is fixed at its source, never by relaxing the policy. The dev
 * server keeps Vite's defaults, because hot reload needs inline scripts. The production image sends
 * the same headers from docker/security-headers.conf; scripts/nginx-headers.test.ts keeps the two
 * identical.
 */
export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
