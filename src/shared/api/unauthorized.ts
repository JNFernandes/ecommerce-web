import { logger } from '@/shared/lib/logger';
import { safeReturnPath } from '@/shared/lib/returnPath';
import { beginEnd, finishEnd } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';

/** Route of the sign-in screen (owned by the `auth` feature). */
export const SIGN_IN_PATH = '/sign-in';

/** Route of the register screen (owned by the `auth` feature). */
export const REGISTER_PATH = '/register';

/** Why a session ends: the person signed out, a request was refused, or the credentials expired. */
export type EndReason = 'signedOut' | 'unauthorized' | 'expired';

/** Navigates to `to` and resolves once the navigation has finished. */
export type SessionNavigator = (to: string) => Promise<void>;

let navigate: SessionNavigator = (to) => {
  window.location.assign(to);
  return Promise.resolve();
};

/** The app installs router navigation here; the default is a full page load. */
export function setSessionNavigator(next: SessionNavigator): void {
  navigate = next;
}

/** Builds the sign-in URL that returns to `returnTo` (validated as a relative path). */
export function signInUrl(returnTo: string): string {
  const path = safeReturnPath(returnTo);
  return path === '/' ? SIGN_IN_PATH : `${SIGN_IN_PATH}?returnTo=${encodeURIComponent(path)}`;
}

/**
 * The only place a session ends (principle II, research R4). Acts only while a session is active,
 * so concurrent callers act exactly once. In two phases (research R3): the credentials are dropped
 * and in-flight session requests aborted at once; then, after navigating (home for `signedOut`,
 * sign-in with the current location otherwise), the view is cleared and the session-end
 * listeners run. Never rejects.
 *
 * `revoke` (sign-out only) receives the refresh token captured as the credentials are dropped,
 * before navigating; it is not called when no session was active.
 */
export async function endSession(
  reason: EndReason,
  revoke?: (refreshToken: string) => void,
): Promise<void> {
  const { pathname, search, hash } = window.location;
  const ended = beginEnd();
  if (!ended) return;
  if (revoke && ended.refreshToken !== null) revoke(ended.refreshToken);

  const ui = useUiStore.getState();
  if (reason === 'signedOut') ui.clearSignInNotice();
  else ui.setSignInNotice({ kind: 'sessionEnded' });

  const to = reason === 'signedOut' ? '/' : signInUrl(`${pathname}${search}${hash}`);
  try {
    await navigate(to);
  } catch (error) {
    logger.warn('navigation after session end failed', {
      reason,
      name: error instanceof Error ? error.name : 'NonError',
    });
  } finally {
    finishEnd(ended.epoch);
  }
}

/**
 * The single 401 handler, called by the HTTP client (REST 401, GraphQL `UNAUTHENTICATED`, SSE 401)
 * and the session clock. A 401 without an active session (wrong credentials on the sign-in form)
 * is left to the caller.
 */
export function handleUnauthorized(): void {
  void endSession('unauthorized');
}
