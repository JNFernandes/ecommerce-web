import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';

/** Roles documented by ecommerce-identity. */
export type Role = 'CUSTOMER' | 'ADMIN';

/**
 * Who is signed in, as verified by Identity (`GET /api/identity/users/me`, ADR 0001). Never derived
 * from decoding the token in the browser.
 */
export interface SessionProfile {
  readonly userId: string;
  readonly roles: readonly Role[];
  /** Absent for users that never held `CUSTOMER` (admins). */
  readonly customerId?: string | undefined;
}

interface SessionState {
  readonly accessToken: string | null;
  readonly profile: SessionProfile | null;
}

/**
 * In-memory session (constitution principle II, ADR 0001). The token lives only in this closure:
 * never in browser storage, cookies, the URL or logs, so a page reload ends the session.
 */
const sessionStore = createStore<SessionState>()(() => ({ accessToken: null, profile: null }));

/** Starts a session with a token and the profile Identity verified for it. */
export function startSession(accessToken: string, profile: SessionProfile): void {
  sessionStore.setState({ accessToken, profile });
}

/** Ends the session. Returns `true` only if a session was active, so callers can act once. */
export function clearSession(): boolean {
  const wasActive = sessionStore.getState().accessToken !== null;
  sessionStore.setState({ accessToken: null, profile: null });
  return wasActive;
}

/** For `shared/api` only: the bearer token to send. Components never read the token. */
export function getAccessToken(): string | null {
  return sessionStore.getState().accessToken;
}

export interface SessionView {
  readonly isAuthenticated: boolean;
  readonly profile: SessionProfile | null;
}

const selectView = (state: SessionState): SessionProfile | null => state.profile;

/** React view of the session without the token: whether someone is signed in, and who. */
export function useSession(): SessionView {
  const profile = useStore(sessionStore, selectView);
  return { isAuthenticated: profile !== null, profile };
}

/** True when the signed-in user holds `role`. A UI convenience only: services enforce roles. */
export function hasRole(profile: SessionProfile | null, role: Role): boolean {
  return profile?.roles.includes(role) ?? false;
}
