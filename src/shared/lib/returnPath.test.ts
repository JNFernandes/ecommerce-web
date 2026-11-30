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
});
