const FALLBACK = '/';
const BASE = 'http://return-path.invalid';

/** Sign-in and register: returning there after signing in would loop (research R10). */
const AUTH_PAGE = /^\/(?:sign-in|register)\/?$/i;

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function isAuthPage(pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname); // The router matches decoded paths.
  } catch {
    return true; // Malformed escapes: not a path worth returning to.
  }
  return AUTH_PAGE.test(decoded);
}

/**
 * Returns `candidate` only if it is a same-app relative path (`/orders/1?x=y#z`); anything else,
 * including absolute URLs, protocol-relative `//host`, backslash tricks and control characters,
 * becomes `/`. So does a path to the sign-in or register page (any case, optional trailing
 * slash), which would loop. Prevents open redirects after sign-in (constitution principle II).
 */
export function safeReturnPath(candidate: string | null | undefined): string {
  if (!candidate?.startsWith('/')) return FALLBACK;
  if (candidate.startsWith('//') || candidate.includes('\\')) return FALLBACK;
  if (hasControlCharacter(candidate)) return FALLBACK;
  let url: URL;
  try {
    url = new URL(candidate, BASE);
  } catch {
    return FALLBACK;
  }
  if (url.origin !== BASE) return FALLBACK;
  if (isAuthPage(url.pathname)) return FALLBACK;
  return `${url.pathname}${url.search}${url.hash}`;
}
