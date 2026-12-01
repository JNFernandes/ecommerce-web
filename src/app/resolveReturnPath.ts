import { matchRoutes, type RouteObject } from 'react-router';
import { safeReturnPath } from '@/shared/lib/returnPath';

const HOME = '/';

/**
 * Where to go after signing in (research R10): `candidate` checked by `safeReturnPath` (relative,
 * same origin, not sign-in or register), then matched against `routes`. A path that matches no
 * route, or only the catch-all (`*`, the 404 page), resolves to `/`. Query and hash are kept.
 */
export function resolveReturnPath(
  candidate: string | null | undefined,
  routes: readonly RouteObject[],
): string {
  const path = safeReturnPath(candidate);
  if (path === HOME) return HOME;
  const matches = matchRoutes([...routes], path);
  const deepest = matches?.at(-1);
  if (deepest === undefined || deepest.route.path === '*') return HOME;
  return path;
}
