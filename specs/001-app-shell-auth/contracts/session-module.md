# Contract: session and auth modules (internal interfaces)

The interfaces `features` and `app` may use, and the ones reserved for `shared/api`. Signatures
are the contract; bodies belong to the implementation.

## `@/shared/api/auth` — public to features and app

```ts
/** Signs in: login → GET /users/me with the new token → starts the session.
 *  Resolves with the confirmed profile; rejects with ApiError. If `signal` aborts before the
 *  session starts, nothing is started (late responses are discarded). */
signIn(input: { email: string; password: string }, signal?: AbortSignal): Promise<SessionProfile>;

/** Registers, then signs in with the same credentials.
 *  Rejects with { stage: 'register', error: ApiError } or { stage: 'signIn', error: ApiError }
 *  so the hook can show the register error or hand off to sign-in with `accountReady`. */
registerAndSignIn(
  input: { name: string; email: string; password: string },
  signal?: AbortSignal,
): Promise<SessionProfile>;

/** Ends the session locally at once, navigates home, revokes the refresh token in the
 *  background (once, no retry). Resolves after navigation. Never rejects. */
signOut(): Promise<void>;
```

`RegisterAndSignInError` is exported as a class with `stage` and `error`.

## `@/shared/api/unauthorized` — central end of session

```ts
type EndReason = 'signedOut' | 'unauthorized' | 'expired';

/** The only place a session ends. Acts only from status 'active' (exactly once). */
endSession(reason: EndReason): Promise<void>;

/** Called by the HTTP client (REST 401, GraphQL UNAUTHENTICATED, SSE 401) and the session clock. */
handleUnauthorized(): void;              // = void endSession('unauthorized')

/** Installed once by the app: router navigation, resolved when the navigation finishes. */
setSessionNavigator(navigate: (to: string) => Promise<void>): void;

/** Builds `/sign-in?returnTo=…` (omitted when the path is `/`). */
signInUrl(returnTo: string): string;

SIGN_IN_PATH = '/sign-in';
REGISTER_PATH = '/register';
```

## `@/shared/store/session`

Public (features, app, shared):

```ts
type Role = 'CUSTOMER' | 'ADMIN';
interface SessionProfile { userId; name; email; roles: readonly Role[]; customerId?: string }
type SessionStatus = 'signedOut' | 'active' | 'ending';
interface SessionView { isAuthenticated: boolean; status: SessionStatus; profile: SessionProfile | null }

useSession(): SessionView;
hasRole(profile: SessionProfile | null, role: Role): boolean;
/** Runs after every session end (all reasons), once the view is cleared. Returns an unsubscribe. */
onSessionEnd(listener: () => void): () => void;
```

Reserved for `src/shared/api/**` (ESLint `no-restricted-imports` in `src/features/**` and
`src/app/**`):

```ts
startSession(credentials: Credentials, profile: SessionProfile): number;   // returns epoch
replaceCredentials(epoch: number, credentials: Credentials): boolean;     // false if epoch is stale
beginEnd(): { epoch: number; refreshToken: string | null } | null;        // null unless active
finishEnd(epoch: number): void;
getAccessToken(): string | null;
getRefreshToken(): string | null;
getCredentialsClock(): { expiresAt: number; renewAt: number } | null;
getSessionSignal(): AbortSignal | undefined;
getEpoch(): number;
```

## `@/shared/api/client` — additions

```ts
interface RequestOptions<S> {
  // …existing fields…
  /** 'session' (default): bearer from the session, linked to the session abort signal, 401 →
   *  handleUnauthorized. 'none': no bearer, 401 returned to the caller. { bearer }: explicit
   *  token (sign-in's /users/me only), 401 returned to the caller. */
  readonly auth?: 'session' | 'none' | { readonly bearer: string };
}
```

## `@/shared/store/ui` — additions

```ts
type SignInNotice = { kind: 'sessionEnded' } | { kind: 'accountReady'; email: string };
signInNotice: SignInNotice | null;
setSignInNotice(notice: SignInNotice): void;
clearSignInNotice(): void;
```

## `@/features/auth` — public to app

```ts
SignInPage, RegisterPage            // lazy route components
useSignOut(): { signOut(): void; isSigningOut: boolean }
authKeys                            // the feature's single key factory (mutation keys)
```

## `@/shared/lib`

```ts
initialsOf(name: string): string;                  // "Ada Lovelace" → "AL"; "" → "?"
safeReturnPath(candidate: string | null | undefined): string;   // extended per data-model
```
