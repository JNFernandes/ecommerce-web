const FALLBACK = '/';
const BASE = 'http://return-path.invalid';

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Returns `candidate` only if it is a same-app relative path (`/orders/1?x=y#z`); anything else,
 * including absolute URLs, protocol-relative `//host`, backslash tricks and control characters,
 * becomes `/`. Prevents open redirects after sign-in (constitution principle II).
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
  return `${url.pathname}${url.search}${url.hash}`;
}
