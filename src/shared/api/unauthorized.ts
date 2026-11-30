import { safeReturnPath } from '@/shared/lib/returnPath';
import { clearSession } from '@/shared/store/session';

/** Route of the sign-in screen (owned by the `auth` feature). */
export const SIGN_IN_PATH = '/sign-in';

export type SignInNavigator = (signInUrl: string) => void;

let navigate: SignInNavigator = (url) => {
  window.location.assign(url);
};

/** The app installs router navigation here; the default is a full page load. */
export function setSignInNavigator(next: SignInNavigator): void {
  navigate = next;
}

/** Builds the sign-in URL that returns to `returnTo` (validated as a relative path). */
export function signInUrl(returnTo: string): string {
  const path = safeReturnPath(returnTo);
  return path === '/' ? SIGN_IN_PATH : `${SIGN_IN_PATH}?returnTo=${encodeURIComponent(path)}`;
}

/**
 * The single 401 handler (principle II). Clears the session and navigates to sign-in, keeping
 * the current location. Acts only when a session was active, so concurrent 401s act once and a
 * 401 for wrong credentials on the sign-in form is left to that form.
 */
export function handleUnauthorized(): void {
  if (!clearSession()) return;
  const { pathname, search, hash } = window.location;
  navigate(signInUrl(`${pathname}${search}${hash}`));
}
