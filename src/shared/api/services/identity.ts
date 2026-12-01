import { z } from 'zod';
import { logger } from '@/shared/lib/logger';
import type { Role, SessionProfile } from '@/shared/store/session';
import { apiRequest } from '../client';

/**
 * ecommerce-identity (`ecommerce-identity/README.md`), behind the gateway at `/api/identity/...`.
 * Each function maps to one documented endpoint (specs/001-app-shell-auth/contracts/identity-api.md).
 * The session profile comes from `GET /users/me` (ADR 0001). `login`, `refresh` and `logout` handle
 * tokens: only `shared/api/auth` may call them (lint-enforced for features and app).
 */
export const identityPaths = {
  register: () => '/identity/auth/register',
  login: () => '/identity/auth/login',
  refresh: () => '/identity/auth/refresh',
  logout: () => '/identity/auth/logout',
  me: () => '/identity/users/me',
  myPassword: () => '/identity/users/me/password',
  users: () => '/identity/users',
  user: (id: string) => `/identity/users/${encodeURIComponent(id)}`,
  userStatus: (id: string) => `/identity/users/${encodeURIComponent(id)}/status`,
  userRoles: (id: string) => `/identity/users/${encodeURIComponent(id)}/roles`,
  audit: () => '/identity/audit',
} as const;

/** Timeout of the background `POST /auth/logout` (research R7). */
export const LOGOUT_TIMEOUT_MS = 5_000;

/** `200` of `POST /auth/login` and `POST /auth/refresh`. `expiresIn` is in seconds (A-10). */
export const tokenResponseSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().positive(),
});
export type TokenResponse = z.infer<typeof tokenResponseSchema>;

/** `201` of `POST /auth/register`: validated, then discarded (the session comes from login). */
export const registerResponseSchema = z.object({
  id: z.string(),
  customerId: z.string(),
  email: z.string(),
  name: z.string(),
  roles: z.array(z.string()),
  createdAt: z.string(),
});
export type RegisterResponse = z.infer<typeof registerResponseSchema>;

/**
 * `200` of `GET /users/me`. `roles` accepts any string (unknown roles are dropped by
 * `toSessionProfile`); `customerId` is absent for users who never held `CUSTOMER`.
 */
export const meResponseSchema = z.object({
  id: z.string().min(1),
  customerId: z.string().optional(),
  email: z.string(),
  name: z.string(),
  roles: z.array(z.string()),
  status: z.string(),
  createdAt: z.string(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/** `POST /auth/login`. Public endpoint: no bearer, a `401` goes to the caller. Never retried. */
export function login(
  body: { readonly email: string; readonly password: string },
  signal?: AbortSignal,
): Promise<TokenResponse> {
  return apiRequest(identityPaths.login(), {
    method: 'POST',
    body: { email: body.email, password: body.password },
    schema: tokenResponseSchema,
    auth: 'none',
    signal,
  });
}

/** `POST /auth/register`. Public endpoint: no bearer. Never retried. */
export function register(
  body: { readonly email: string; readonly name: string; readonly password: string },
  signal?: AbortSignal,
): Promise<RegisterResponse> {
  return apiRequest(identityPaths.register(), {
    method: 'POST',
    body: { email: body.email, name: body.name, password: body.password },
    schema: registerResponseSchema,
    auth: 'none',
    signal,
  });
}

/**
 * `GET /users/me`. During sign-in it runs with the new token (`{ bearer }`) before the session
 * exists, and a `401` goes to the caller; `'session'` is for later stories. A safe read: the
 * client retries it within its bounded retry policy.
 */
export function getMe(
  auth: { readonly bearer: string } | 'session',
  signal?: AbortSignal,
): Promise<MeResponse> {
  return apiRequest(identityPaths.me(), { schema: meResponseSchema, auth, signal });
}

/**
 * `POST /auth/refresh`. Never retried: Identity revokes the whole session when a refresh token is
 * reused. Single-flight is the session clock's job.
 */
export function refresh(refreshToken: string, signal?: AbortSignal): Promise<TokenResponse> {
  return apiRequest(identityPaths.refresh(), {
    method: 'POST',
    body: { refreshToken },
    schema: tokenResponseSchema,
    auth: 'none',
    signal,
  });
}

/**
 * `POST /auth/logout` (`204`, no body). Fire-and-forget after the local sign-out: not linked to
 * the session's abort signal, its own 5 s timeout, never retried.
 */
export async function logout(refreshToken: string): Promise<void> {
  await apiRequest(identityPaths.logout(), {
    method: 'POST',
    body: { refreshToken },
    auth: 'none',
    timeoutMs: LOGOUT_TIMEOUT_MS,
  });
}

const KNOWN_ROLES: readonly string[] = ['CUSTOMER', 'ADMIN'] satisfies readonly Role[];

function isRole(value: string): value is Role {
  return KNOWN_ROLES.includes(value);
}

/**
 * Builds the session profile from a validated `/users/me` response (research R13). Keeps only
 * the documented roles; unknown ones are dropped and logged at `warn` by count only.
 */
export function toSessionProfile(me: MeResponse): SessionProfile {
  const roles = me.roles.filter(isRole);
  const unknownRoles = me.roles.length - roles.length;
  if (unknownRoles > 0) logger.warn('profile has unknown roles', { unknownRoles });
  return {
    userId: me.id,
    name: me.name,
    email: me.email,
    roles,
    ...(me.customerId === undefined ? {} : { customerId: me.customerId }),
  };
}
