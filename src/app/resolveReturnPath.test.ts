import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';
import { resolveReturnPath } from './resolveReturnPath';
import { buildRoutes } from './routes';

function Page() {
  return null;
}

/** A route table shaped like the app's: a layout with an index, pages, a param route and `*`. */
const routes: RouteObject[] = [
  {
    path: '/',
    Component: Page,
    children: [
      { index: true, Component: Page },
      { path: 'orders', Component: Page },
      { path: 'orders/:orderId', Component: Page },
      { path: 'sign-in', Component: Page },
      { path: '*', Component: Page },
    ],
  },
];

describe('resolveReturnPath', () => {
  it.each([
    ['a known page with query and hash', '/orders?page=2#top'],
    ['a parameterised page', '/orders/order-fake-1'],
    ['the home page', '/'],
  ])('should_keep_%s', (_label, path) => {
    expect(resolveReturnPath(path, routes)).toBe(path);
  });

  it.each([
    ['a path only the catch-all matches', '/nowhere?x=1'],
    ['a nested unknown path', '/orders/order-fake-1/unknown'],
    ['an absolute url', 'https://evil.example/orders'],
    ['a protocol-relative url', '//evil.example'],
    ['the sign-in page', '/sign-in'],
    ['a missing value', null],
    ['an empty value', ''],
  ])('should_fall_back_to_home_for_%s', (_label, path) => {
    expect(resolveReturnPath(path, routes)).toBe('/');
  });

  it('should_fall_back_to_home_when_no_route_matches_at_all', () => {
    const withoutCatchAll: RouteObject[] = [{ path: '/orders', Component: Page }];
    expect(resolveReturnPath('/cart', withoutCatchAll)).toBe('/');
    expect(resolveReturnPath('/orders', withoutCatchAll)).toBe('/orders');
  });

  it('should_resolve_against_the_app_route_table', () => {
    const appRoutes = buildRoutes();
    expect(resolveReturnPath('/', appRoutes)).toBe('/');
    expect(resolveReturnPath('/definitely-not-a-page', appRoutes)).toBe('/');
  });
});
