import { describe, expect, it } from 'vitest';
import { backToShopHref, shopLinkState } from './backToShop';

describe('shopLinkState', () => {
  it('should_carry_the_shop_query_string', () => {
    expect(shopLinkState('?q=key&stock=in')).toEqual({ shopSearch: '?q=key&stock=in' });
    expect(shopLinkState('')).toEqual({ shopSearch: '' });
  });
});

describe('backToShopHref', () => {
  it('should_return_to_the_same_shop_view', () => {
    expect(backToShopHref({ shopSearch: '?q=key&stock=in&sort=name-desc&page=2' })).toBe(
      '/?q=key&stock=in&sort=name-desc&page=2',
    );
  });

  it('should_reserialise_the_view_and_drop_anything_invalid', () => {
    expect(backToShopHref({ shopSearch: '?q=key&sort=price' })).toBe('/?q=key');
    expect(backToShopHref({ shopSearch: '?x=1&page=abc' })).toBe('/');
  });

  it('should_accept_a_query_string_without_the_question_mark', () => {
    expect(backToShopHref({ shopSearch: 'stock=in' })).toBe('/?stock=in');
  });

  it.each([undefined, null, 'q=key', 42, {}, { shopSearch: 7 }, { shopSearch: null }, []])(
    'should_fall_back_to_the_default_shop_for_%o',
    (state) => {
      expect(backToShopHref(state)).toBe('/');
    },
  );

  it.each([
    'https://evil.example/?q=key',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
  ])('should_never_leave_the_shop_for_%s', (shopSearch) => {
    const href = backToShopHref({ shopSearch });
    expect(href.startsWith('/')).toBe(true);
    expect(href.startsWith('//')).toBe(false);
    expect(href).not.toContain('evil.example/');
    expect(href === '/' || href.startsWith('/?')).toBe(true);
  });
});
