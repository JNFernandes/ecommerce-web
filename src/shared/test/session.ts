import {
  beginEnd,
  finishEnd,
  startSession,
  type Credentials,
  type EndReason,
  type SessionProfile,
} from '@/shared/store/session';

/** A customer profile as the session keeps it (see `customerProfileFixture`). */
export const testCustomerProfile: SessionProfile = {
  userId: 'user-fake-1',
  name: 'Ada Lovelace',
  email: 'customer@example.test',
  roles: ['CUSTOMER'],
  customerId: 'customer-fake-1',
};

/** An administrator profile without `customerId` (see `adminProfileFixture`). */
export const testAdminProfile: SessionProfile = {
  userId: 'user-fake-admin',
  name: 'Grace Hopper',
  email: 'admin@example.test',
  roles: ['ADMIN'],
};

/** Credentials valid for 15 minutes from now, renewing a minute before expiry. */
export function testCredentials(overrides: Partial<Credentials> = {}): Credentials {
  const expiresAt = Date.now() + 900_000;
  return {
    accessToken: 'fake-access-token-1',
    refreshToken: 'fake-refresh-token-1',
    expiresAt,
    renewAt: expiresAt - 60_000,
    ...overrides,
  };
}

/** Starts an active session directly (no HTTP) and returns its epoch. */
export function startTestSession(
  profile: SessionProfile = testCustomerProfile,
  credentials: Credentials = testCredentials(),
): number {
  return startSession(credentials, profile);
}

/** Ends any session (active or ending) without navigating; for `afterEach`. */
export function resetSession(): void {
  endTestSession('signedOut');
}

/** Ends the active session with `reason` (both phases, no navigation), as `endSession` would. */
export function endTestSession(reason: EndReason): void {
  const ended = beginEnd();
  if (ended) finishEnd(ended.epoch, reason);
}

/**
 * Moves an active session to `ending` (credentials dropped, profile kept), as `endSession` does
 * before it navigates. Returns the function that finishes the end (`signedOut`).
 */
export function beginTestSessionEnd(): () => void {
  const ended = beginEnd();
  return () => {
    if (ended) finishEnd(ended.epoch, 'signedOut');
  };
}
