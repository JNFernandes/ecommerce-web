import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHOP_VIEW,
  parseShopView,
  SEARCH_MAX_LENGTH,
  SHOP_PAGE_SIZE,
  toSearchParams,
  withChange,
  type ShopView,
} from './shopView';

function parse(search: string): ShopView {
  return parseShopView(new URLSearchParams(search));
}

describe('shop view constants', () => {
  it('should_use_24_per_page_and_a_100_character_search', () => {
    expect(SHOP_PAGE_SIZE).toBe(24);
    expect(SEARCH_MAX_LENGTH).toBe(100);
    expect(DEFAULT_SHOP_VIEW).toEqual({ q: '', inStockOnly: false, sort: 'featured', page: 1 });
  });
});

describe('parseShopView', () => {
  it('should_return_the_defaults_for_an_empty_address', () => {
    expect(parse('')).toEqual(DEFAULT_SHOP_VIEW);
  });

  it('should_read_every_param', () => {
    expect(parse('?q=key&stock=in&sort=name-desc&page=3')).toEqual({
      q: 'key',
      inStockOnly: true,
      sort: 'name-desc',
      page: 3,
    });
    expect(parse('?sort=name-asc').sort).toBe('name-asc');
  });

  it.each(['?q=', '?q=%20%20%20', '?q=%09'])('should_treat_%s_as_no_search', (search) => {
    expect(parse(search).q).toBe('');
  });

  it('should_trim_the_search', () => {
    expect(parse('?q=%20%20Mouse%20').q).toBe('Mouse');
  });

  it('should_trim_then_cap_a_long_search_at_100_characters', () => {
    const long = `  ${'a'.repeat(120)}  `;
    expect(parse(`?q=${encodeURIComponent(long)}`).q).toBe('a'.repeat(100));
  });

  it.each(['?stock=yes', '?stock=IN', '?stock=', '?stock=out'])(
    'should_ignore_%s_for_the_stock_filter',
    (search) => {
      expect(parse(search).inStockOnly).toBe(false);
    },
  );

  it.each(['?sort=price', '?sort=NAME-ASC', '?sort=', '?sort=featured'])(
    'should_fall_back_to_featured_for_%s',
    (search) => {
      expect(parse(search).sort).toBe('featured');
    },
  );

  it.each(['?page=abc', '?page=0', '?page=-2', '?page=02', '?page=1.5', '?page=10000', '?page='])(
    'should_fall_back_to_page_1_for_%s',
    (search) => {
      expect(parse(search).page).toBe(1);
    },
  );

  it.each([
    ['?page=1', 1],
    ['?page=2', 2],
    ['?page=9999', 9999],
  ])('should_accept_%s', (search, page) => {
    expect(parse(search).page).toBe(page);
  });

  it('should_use_the_first_value_of_a_repeated_param', () => {
    expect(parse('?q=mouse&q=key&sort=name-desc&sort=name-asc&page=2&page=3')).toEqual({
      q: 'mouse',
      inStockOnly: false,
      sort: 'name-desc',
      page: 2,
    });
  });

  it('should_drop_unknown_params', () => {
    expect(parse('?x=1&utm_source=mail&q=hub')).toEqual({ ...DEFAULT_SHOP_VIEW, q: 'hub' });
  });
});

describe('toSearchParams', () => {
  it('should_omit_every_default', () => {
    expect(toSearchParams(DEFAULT_SHOP_VIEW).toString()).toBe('');
  });

  it('should_write_the_params_in_a_stable_order', () => {
    const view: ShopView = { q: 'usb hub', inStockOnly: true, sort: 'name-asc', page: 2 };
    expect(toSearchParams(view).toString()).toBe('q=usb+hub&stock=in&sort=name-asc&page=2');
  });

  it('should_omit_page_1', () => {
    expect(toSearchParams({ ...DEFAULT_SHOP_VIEW, sort: 'name-desc' }).toString()).toBe(
      'sort=name-desc',
    );
  });

  it.each<ShopView>([
    DEFAULT_SHOP_VIEW,
    { q: 'key', inStockOnly: false, sort: 'featured', page: 1 },
    { q: '', inStockOnly: true, sort: 'name-desc', page: 1 },
    { q: 'sku-004', inStockOnly: true, sort: 'name-asc', page: 7 },
    { q: 'a&b=c?d #e', inStockOnly: false, sort: 'featured', page: 9999 },
    { q: 'ü'.repeat(100), inStockOnly: true, sort: 'name-desc', page: 2 },
  ])('should_round_trip_%o', (view) => {
    expect(parseShopView(toSearchParams(view))).toEqual(view);
  });
});

describe('withChange', () => {
  const view: ShopView = { q: 'key', inStockOnly: false, sort: 'featured', page: 3 };

  it.each<Partial<ShopView>>([{ q: 'mouse' }, { inStockOnly: true }, { sort: 'name-asc' }])(
    'should_reset_the_page_when_%o_changes',
    (patch) => {
      expect(withChange(view, patch)).toEqual({ ...view, ...patch, page: 1 });
    },
  );

  it('should_keep_the_page_when_only_the_page_changes', () => {
    expect(withChange(view, { page: 4 })).toEqual({ ...view, page: 4 });
  });

  it('should_keep_the_page_when_a_value_is_set_to_what_it_already_is', () => {
    expect(withChange(view, { q: 'key', sort: 'featured' })).toEqual(view);
  });
});
