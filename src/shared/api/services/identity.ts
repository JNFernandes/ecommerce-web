/**
 * ecommerce-identity (`ecommerce-identity/README.md`), behind the gateway at `/api/identity/...`.
 * Functions arrive with the sign-in and admin stories; each maps to one documented endpoint.
 * The session profile comes from `GET /users/me` (ADR 0001).
 */
export const identityPaths = {
  register: () => '/identity/auth/register',
  login: () => '/identity/auth/login',
  logout: () => '/identity/auth/logout',
  me: () => '/identity/users/me',
  myPassword: () => '/identity/users/me/password',
  users: () => '/identity/users',
  user: (id: string) => `/identity/users/${encodeURIComponent(id)}`,
  userStatus: (id: string) => `/identity/users/${encodeURIComponent(id)}/status`,
  userRoles: (id: string) => `/identity/users/${encodeURIComponent(id)}/roles`,
  audit: () => '/identity/audit',
} as const;
