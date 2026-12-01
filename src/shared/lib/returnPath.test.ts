import { describe, expect, it } from 'vitest';
import { safeReturnPath } from './returnPath';

describe('safeReturnPath', () => {
  it('should_keep_a_relative_path_with_query_and_hash', () => {
    expect(safeReturnPath('/orders/abc?page=2#top')).toBe('/orders/abc?page=2#top');
  });

  it.each([
    ['empty', ''],
    ['missing', null],
    ['absolute url', 'https://evil.example/'],
    ['protocol relative', '//evil.example'],
    ['backslash', '/\\evil.example'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['relative without slash', 'orders'],
    ['control character', '/orders\n/x'],
  ])('should_fall_back_to_home_for_%s', (_label, value) => {
    expect(safeReturnPath(value)).toBe('/');
  });

  it.each([
    ['the sign-in page', '/sign-in'],
    ['the register page', '/register'],
    ['sign-in in upper case with a trailing slash', '/SIGN-IN/'],
    ['register with a query', '/register?x=1'],
    ['sign-in with a hash', '/sign-in#top'],
    ['register with a trailing slash and query', '/Register/?returnTo=%2Forders'],
    ['a percent-encoded sign-in', '/sign%2Din'],
    ['a malformed escape', '/orders%E0%A4%A'],
  ])('should_fall_back_to_home_for_%s', (_label, value) => {
    expect(safeReturnPath(value)).toBe('/');
  });

  it('should_keep_the_whole_return_path_including_query_and_hash', () => {
    expect(safeReturnPath('/orders?page=2#top')).toBe('/orders?page=2#top');
  });

  it.each([
    ['a longer path that starts like sign-in', '/sign-in-help'],
    ['a nested path under register', '/register/terms'],
  ])('should_keep_%s', (_label, value) => {
    expect(safeReturnPath(value)).toBe(value);
  });
});
