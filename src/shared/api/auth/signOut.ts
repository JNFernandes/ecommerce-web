import { logger } from '@/shared/lib/logger';
import { ApiError } from '../errors';
import { logout } from '../services/identity';
import { endSession } from '../unauthorized';

/** Revokes the refresh token once, in the background; a failure is logged with the status only. */
function revokeInBackground(refreshToken: string): void {
  logout(refreshToken).catch((error: unknown) => {
    logger.warn('sign-out revocation failed', {
      status: error instanceof ApiError ? error.status : 0,
    });
  });
}

/**
 * Signs out (research R7): ends the session locally at once (credentials dropped, in-flight
 * requests aborted), revokes the refresh token with `POST /auth/logout` in the background (once,
 * no retry, not awaited), and resolves after navigating home and clearing the view. Does nothing
 * without an active session. Never rejects.
 */
export function signOut(): Promise<void> {
  return endSession('signedOut', revokeInBackground);
}
