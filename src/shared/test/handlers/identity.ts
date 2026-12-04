import { http, HttpResponse, type HttpHandler } from 'msw';

/**
 * MSW handlers for ecommerce-identity, shaped exactly like `ecommerce-identity/README.md`
 * (see specs/001-app-shell-auth/contracts/identity-api.md). Every value is obviously fake.
 *
 * Usage: `server.use(...identityHandlers)` for the happy path, then
 * `server.use(identityError('login', 401))` to override one endpoint.
 */

const BASE = '/api/identity';

/** The URL each documented endpoint is served at (as the client sends it). */
export const identityUrls = {
  login: `${BASE}/auth/login`,
  register: `${BASE}/auth/register`,
  refresh: `${BASE}/auth/refresh`,
  logout: `${BASE}/auth/logout`,
  me: `${BASE}/users/me`,
} as const;

export type IdentityEndpoint = keyof typeof identityUrls;

const METHOD: Record<IdentityEndpoint, 'get' | 'post'> = {
  login: 'post',
  register: 'post',
  refresh: 'post',
  logout: 'post',
  me: 'get',
};

/** `POST /auth/login` 200 body. `expiresIn` is in seconds (assumption A-10). */
export const tokenFixture = {
  accessToken: 'fake-access-token-1',
  refreshToken: 'fake-refresh-token-1',
  tokenType: 'Bearer',
  expiresIn: 900,
} as const;

/** `POST /auth/refresh` 200 body: both tokens rotated. */
export const rotatedTokenFixture = {
  accessToken: 'fake-access-token-2',
  refreshToken: 'fake-refresh-token-2',
  tokenType: 'Bearer',
  expiresIn: 900,
} as const;

/** `GET /users/me` 200 body for a customer. */
export const customerProfileFixture = {
  id: 'user-fake-1',
  customerId: 'customer-fake-1',
  email: 'customer@example.test',
  name: 'Ada Lovelace',
  roles: ['CUSTOMER'],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
} as const;

/** `GET /users/me` 200 body for an administrator that never held `CUSTOMER` (no `customerId`). */
export const adminProfileFixture = {
  id: 'user-fake-admin',
  email: 'admin@example.test',
  name: 'Grace Hopper',
  roles: ['ADMIN'],
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00Z',
} as const;

/** `POST /auth/register` 201 body. */
export const registeredFixture = {
  id: customerProfileFixture.id,
  customerId: customerProfileFixture.customerId,
  email: customerProfileFixture.email,
  name: customerProfileFixture.name,
  roles: ['CUSTOMER'],
  createdAt: customerProfileFixture.createdAt,
} as const;

/** The happy path for every Identity endpoint US-01 consumes. */
export const identityHandlers: readonly HttpHandler[] = [
  http.post(identityUrls.login, () => HttpResponse.json(tokenFixture)),
  http.post(identityUrls.register, () => HttpResponse.json(registeredFixture, { status: 201 })),
  http.get(identityUrls.me, () => HttpResponse.json(customerProfileFixture)),
  http.post(identityUrls.refresh, () => HttpResponse.json(rotatedTokenFixture)),
  http.post(identityUrls.logout, () => new HttpResponse(null, { status: 204 })),
];

/** Answers `GET /users/me` with `profile` (e.g. `adminProfileFixture`). */
export function identityMe(profile: object): HttpHandler {
  return http.get(identityUrls.me, () => HttpResponse.json(profile));
}

export type IdentityFailure = 400 | 401 | 403 | 409 | 429 | 500 | 'network';

/** The request id the failing Identity scenarios send in `X-Request-Id`. */
export const IDENTITY_REQUEST_ID = 'req-fake-identity-1';

/**
 * Overrides one endpoint with a failure: an HTTP status (body shaped like Identity's, never read
 * for copy, with `X-Request-Id`) or a network error.
 */
export function identityError(endpoint: IdentityEndpoint, failure: IdentityFailure): HttpHandler {
  return http[METHOD[endpoint]](identityUrls[endpoint], () =>
    failure === 'network'
      ? HttpResponse.error()
      : HttpResponse.json(
          { message: 'fake error' },
          { status: failure, headers: { 'X-Request-Id': IDENTITY_REQUEST_ID } },
        ),
  );
}
