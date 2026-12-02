import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { logger } from '@/shared/lib/logger';

/** Roles documented by ecommerce-identity. Unknown roles are dropped before they get here. */
export type Role = 'CUSTOMER' | 'ADMIN';

/**
 * Who is signed in, as verified by Identity (`GET /api/identity/users/me`, ADR 0001). Never derived
 * from decoding the token in the browser. `name` and `email` are for display only: never logged.
 */
export interface SessionProfile {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly roles: readonly Role[];
  /** Absent for users that never held `CUSTOMER` (admins). */
  readonly customerId?: string | undefined;
}

/**
 * The tokens of the active session and when to renew and expire them (epoch milliseconds on the
 * client clock: `expiresAt = receivedAt + expiresIn × 1000`). Readable only inside `shared/api`.
 */
export interface Credentials {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAt: number;
  readonly renewAt: number;
}

/**
 * `signedOut → active → ending → signedOut` (data-model.md). `ending` means the credentials are
 * already gone but the view is kept until navigation away from the current page has finished.
 */
export type SessionStatus = 'signedOut' | 'active' | 'ending';

interface SessionState {
  readonly status: SessionStatus;
  readonly credentials: Credentials | null;
  readonly profile: SessionProfile | null;
  /** Incremented on every start and end; async results compare it before applying. */
  readonly epoch: number;
  /** Aborted when the session ends, cancelling every in-flight session request. */
  readonly abort: AbortController | null;
}

/**
 * In-memory session (constitution principle II, ADR 0001). Credentials live only in this store:
 * never in browser storage, cookies, the URL or logs, so a page reload ends the session.
 */
const sessionStore = createStore<SessionState>()(() => ({
  status: 'signedOut',
  credentials: null,
  profile: null,
  epoch: 0,
  abort: null,
}));

/** Why a session ends: the person signed out, a request was refused, or the credentials expired. */
export type EndReason = 'signedOut' | 'unauthorized' | 'expired';

const endListeners = new Set<(reason: EndReason) => void>();
const startListeners = new Set<(profile: SessionProfile) => void>();

/** Runs every listener with `value`; one failing listener never stops the others. */
function notify<T>(listeners: ReadonlySet<(value: T) => void>, value: T, what: string): void {
  for (const listener of [...listeners]) {
    try {
      listener(value);
    } catch (error) {
      logger.error(`session ${what} listener failed`, {
        name: error instanceof Error ? error.name : 'NonError',
      });
    }
  }
}

/**
 * For `shared/api` only. Starts a session with credentials and the profile Identity confirmed for
 * them, runs the `onSessionStart` listeners with that profile, and returns the new epoch.
 */
export function startSession(credentials: Credentials, profile: SessionProfile): number {
  const previous = sessionStore.getState();
  previous.abort?.abort();
  const epoch = previous.epoch + 1;
  sessionStore.setState({
    status: 'active',
    credentials,
    profile,
    epoch,
    abort: new AbortController(),
  });
  notify(startListeners, profile, 'start');
  return epoch;
}

/**
 * For `shared/api` only. Replaces the credentials after a renewal. Returns `false` and changes
 * nothing when `epoch` is no longer the active session's (it ended or restarted meanwhile).
 */
export function replaceCredentials(epoch: number, credentials: Credentials): boolean {
  const state = sessionStore.getState();
  if (state.status !== 'active' || state.epoch !== epoch) return false;
  sessionStore.setState({ credentials });
  return true;
}

/**
 * For `shared/api` only. First phase of ending the session: drops the credentials at once,
 * aborts every in-flight session request and moves to `ending`. Returns the new epoch (for
 * `finishEnd`) and the refresh token to revoke, or `null` when no session is active, so concurrent
 * callers act exactly once.
 */
export function beginEnd(): { epoch: number; refreshToken: string | null } | null {
  const state = sessionStore.getState();
  if (state.status !== 'active') return null;
  const refreshToken = state.credentials?.refreshToken ?? null;
  const epoch = state.epoch + 1;
  sessionStore.setState({ status: 'ending', credentials: null, epoch, abort: null });
  state.abort?.abort();
  return { epoch, refreshToken };
}

/**
 * For `shared/api` only. Second phase of ending the session, once navigation has finished: clears
 * the profile and runs the `onSessionEnd` listeners with `reason`. Ignored unless `epoch` is the
 * one `beginEnd` returned and the session is still `ending`.
 */
export function finishEnd(epoch: number, reason: EndReason): void {
  const state = sessionStore.getState();
  if (state.status !== 'ending' || state.epoch !== epoch) return;
  sessionStore.setState({ status: 'signedOut', profile: null });
  // One failing listener must not stop the others from discarding data.
  notify(endListeners, reason, 'end');
}

/** For `shared/api` only: the bearer token to send. Components never read the token. */
export function getAccessToken(): string | null {
  return sessionStore.getState().credentials?.accessToken ?? null;
}

/** For `shared/api` only: the refresh token, presented once to renew or revoke. */
export function getRefreshToken(): string | null {
  return sessionStore.getState().credentials?.refreshToken ?? null;
}

/** For `shared/api` only: when the active credentials should be renewed and when they expire. */
export function getCredentialsClock(): { expiresAt: number; renewAt: number } | null {
  const credentials = sessionStore.getState().credentials;
  return credentials ? { expiresAt: credentials.expiresAt, renewAt: credentials.renewAt } : null;
}

/** For `shared/api` only: aborts when the active session ends; `undefined` without a session. */
export function getSessionSignal(): AbortSignal | undefined {
  return sessionStore.getState().abort?.signal;
}

/** For `shared/api` only: the current session epoch. */
export function getEpoch(): number {
  return sessionStore.getState().epoch;
}

/**
 * Runs `listener` with the reason after every session end (sign-out, 401, expiry), once the view
 * is cleared. The app uses it to clear the query cache, and the cart on sign-out. Returns an
 * unsubscribe function.
 */
export function onSessionEnd(listener: (reason: EndReason) => void): () => void {
  endListeners.add(listener);
  return () => {
    endListeners.delete(listener);
  };
}

/**
 * Runs `listener` with the confirmed profile every time a session starts (sign-in, register). The
 * app uses it to hand the cart to the signed-in user. Returns an unsubscribe function.
 */
export function onSessionStart(listener: (profile: SessionProfile) => void): () => void {
  startListeners.add(listener);
  return () => {
    startListeners.delete(listener);
  };
}

/** What components may know about the session: never a token. */
export interface SessionView {
  readonly isAuthenticated: boolean;
  readonly status: SessionStatus;
  readonly profile: SessionProfile | null;
}

const selectStatus = (state: SessionState): SessionStatus => state.status;
const selectProfile = (state: SessionState): SessionProfile | null => state.profile;

/** React view of the session without the token: whether someone is signed in, and who. */
export function useSession(): SessionView {
  const status = useStore(sessionStore, selectStatus);
  const profile = useStore(sessionStore, selectProfile);
  return { isAuthenticated: status === 'active', status, profile };
}

/** True when the signed-in user holds `role`. A UI convenience only: services enforce roles. */
export function hasRole(profile: SessionProfile | null, role: Role): boolean {
  return profile?.roles.includes(role) ?? false;
}
