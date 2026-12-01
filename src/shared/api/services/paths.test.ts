import { describe, expect, it } from 'vitest';
import { identityPaths } from './identity';
import { inventoryPaths } from './inventory';
import { notificationsPaths } from './notifications';
import { ordersPaths } from './orders';

describe('service paths', () => {
  it('should_match_the_documented_gateway_routes', () => {
    expect(identityPaths.login()).toBe('/identity/auth/login');
    expect(identityPaths.register()).toBe('/identity/auth/register');
    expect(identityPaths.refresh()).toBe('/identity/auth/refresh');
    expect(identityPaths.logout()).toBe('/identity/auth/logout');
    expect(identityPaths.me()).toBe('/identity/users/me');
    expect(identityPaths.myPassword()).toBe('/identity/users/me/password');
    expect(identityPaths.users()).toBe('/identity/users');
    expect(identityPaths.audit()).toBe('/identity/audit');
    expect(ordersPaths.place()).toBe('/orders');
    expect(inventoryPaths.products()).toBe('/inventory/products');
    expect(notificationsPaths.list()).toBe('/notifications');
  });

  it('should_encode_user_supplied_identifiers', () => {
    expect(identityPaths.user('a b')).toBe('/identity/users/a%20b');
    expect(identityPaths.userStatus('x/y')).toBe('/identity/users/x%2Fy/status');
    expect(identityPaths.userRoles('?')).toBe('/identity/users/%3F/roles');
    expect(ordersPaths.cancel('1#2')).toBe('/orders/1%232/cancel');
    expect(ordersPaths.confirm('../a')).toBe('/orders/..%2Fa/confirm');
    expect(inventoryPaths.product('SKU 1')).toBe('/inventory/products/SKU%201');
    expect(notificationsPaths.one('n/1')).toBe('/notifications/n%2F1');
  });
});
