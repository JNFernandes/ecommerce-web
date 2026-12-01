import { describe, expect, it } from 'vitest';
import type { Product, ProductPage } from '@/shared/api/services/inventory';
import { matchesSearch, shopResults, sortProducts } from './shopResults';
import { DEFAULT_SHOP_VIEW, type ShopView } from './shopView';

const seeded: readonly Product[] = [
  { id: 'SKU-001', name: 'Wireless Mouse', availableQuantity: 10 },
  { id: 'SKU-002', name: 'Mechanical Keyboard', availableQuantity: 25 },
  { id: 'SKU-003', name: 'USB-C Hub', availableQuantity: 100 },
  { id: 'SKU-004', name: '27-inch Monitor', availableQuantity: 5 },
  { id: 'SKU-005', name: 'Webcam HD', availableQuantity: 0 },
];

function pageOf(items: readonly Product[], total = items.length): ProductPage {
  return { items, total, limit: 200, offset: 0 };
}

function view(patch: Partial<ShopView> = {}): ShopView {
  return { ...DEFAULT_SHOP_VIEW, ...patch };
}

function ids(products: readonly Product[]): string[] {
  return products.map((product) => product.id);
}

/** `count` generated products, `Item 1` … `Item {count}`, in id order. */
function generated(count: number): Product[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `GEN-${String(index + 1).padStart(3, '0')}`,
    name: `Item ${index + 1}`,
    availableQuantity: 10,
  }));
}

describe('matchesSearch', () => {
  const mouse = seeded[0] as Product;
  const monitor = seeded[3] as Product;

  it('should_match_the_name_ignoring_case', () => {
    expect(matchesSearch(mouse, 'mouse')).toBe(true);
    expect(matchesSearch(mouse, 'WIRELESS mo')).toBe(true);
    expect(matchesSearch(mouse, 'keyboard')).toBe(false);
  });

  it('should_match_the_id_ignoring_case_and_surrounding_spaces', () => {
    expect(matchesSearch(monitor, ' sku-004 ')).toBe(true);
    expect(matchesSearch(monitor, 'sku-00')).toBe(true);
    expect(matchesSearch(monitor, 'SKU-001')).toBe(false);
  });

  it('should_match_everything_for_an_empty_or_blank_search', () => {
    expect(matchesSearch(mouse, '')).toBe(true);
    expect(matchesSearch(mouse, '   ')).toBe(true);
  });
});

describe('sortProducts', () => {
  const numbered: Product[] = [
    { id: 'A', name: 'Item 10', availableQuantity: 1 },
    { id: 'B', name: 'item 2', availableQuantity: 1 },
    { id: 'C', name: 'Item 1', availableQuantity: 1 },
  ];

  it('should_sort_by_name_in_natural_order', () => {
    expect(sortProducts(numbered, 'name-asc').map((p) => p.name)).toEqual([
      'Item 1',
      'item 2',
      'Item 10',
    ]);
    expect(sortProducts(numbered, 'name-desc').map((p) => p.name)).toEqual([
      'Item 10',
      'item 2',
      'Item 1',
    ]);
  });

  it('should_keep_catalog_order_for_ties_in_both_directions', () => {
    const ties: Product[] = [
      { id: 'X-1', name: 'Cable', availableQuantity: 1 },
      { id: 'X-2', name: 'cable', availableQuantity: 1 },
      { id: 'X-3', name: 'Adapter', availableQuantity: 1 },
    ];
    expect(ids(sortProducts(ties, 'name-asc'))).toEqual(['X-3', 'X-1', 'X-2']);
    expect(ids(sortProducts(ties, 'name-desc'))).toEqual(['X-1', 'X-2', 'X-3']);
  });

  it('should_keep_catalog_order_for_featured_without_changing_the_input', () => {
    const input = [...numbered];
    expect(ids(sortProducts(input, 'featured'))).toEqual(['A', 'B', 'C']);
    sortProducts(input, 'name-asc');
    expect(ids(input)).toEqual(['A', 'B', 'C']);
  });
});

describe('shopResults', () => {
  it('should_show_the_whole_seeded_catalog_by_default', () => {
    const results = shopResults(pageOf(seeded), view());
    expect(ids(results.products)).toEqual(['SKU-001', 'SKU-002', 'SKU-003', 'SKU-004', 'SKU-005']);
    expect(results).toMatchObject({
      matchCount: 5,
      page: 1,
      pageCount: 1,
      catalogEmpty: false,
      truncated: null,
    });
  });

  it('should_search_by_name_or_sku', () => {
    expect(ids(shopResults(pageOf(seeded), view({ q: 'mouse' })).products)).toEqual(['SKU-001']);
    expect(ids(shopResults(pageOf(seeded), view({ q: ' sku-004 ' })).products)).toEqual([
      'SKU-004',
    ]);
  });

  it('should_hide_sold_out_and_unknown_products_when_in_stock_only', () => {
    const items = [...seeded, { id: 'SKU-006', name: 'Mystery Box', availableQuantity: -1 }];
    const results = shopResults(pageOf(items), view({ inStockOnly: true }));
    expect(ids(results.products)).toEqual(['SKU-001', 'SKU-002', 'SKU-003', 'SKU-004']);
    expect(results.matchCount).toBe(4);
  });

  it('should_report_no_matches_without_calling_the_catalog_empty', () => {
    const results = shopResults(pageOf(seeded), view({ q: 'zzz' }));
    expect(results.products).toEqual([]);
    expect(results.matchCount).toBe(0);
    expect(results.pageCount).toBe(1);
    expect(results.catalogEmpty).toBe(false);
  });

  it('should_flag_an_empty_catalog', () => {
    const results = shopResults(pageOf([]), view());
    expect(results.catalogEmpty).toBe(true);
    expect(results.pageCount).toBe(1);
  });

  it('should_slice_24_products_per_page', () => {
    const items = generated(30);
    const first = shopResults(pageOf(items), view());
    expect(first.products).toHaveLength(24);
    expect(first.pageCount).toBe(2);
    const second = shopResults(pageOf(items), view({ page: 2 }));
    expect(ids(second.products)).toEqual(ids(items.slice(24)));
    expect(second.page).toBe(2);
    expect(second.matchCount).toBe(30);
  });

  it('should_show_page_1_for_a_page_beyond_the_range', () => {
    const results = shopResults(pageOf(generated(30)), view({ page: 5 }));
    expect(results.page).toBe(1);
    expect(results.products[0]?.id).toBe('GEN-001');
  });

  it('should_apply_search_then_filter_then_sort_then_slice', () => {
    const items: Product[] = [
      ...generated(30),
      { id: 'GEN-900', name: 'Item 1 Pro', availableQuantity: 0 },
    ];
    const results = shopResults(
      pageOf(items),
      view({ q: 'item 1', inStockOnly: true, sort: 'name-desc', page: 1 }),
    );
    // "item 1" matches Item 1, Item 10–19 and the sold-out Item 1 Pro; the filter drops the last.
    expect(results.matchCount).toBe(11);
    expect(results.products.map((p) => p.name)).toEqual([
      'Item 19',
      'Item 18',
      'Item 17',
      'Item 16',
      'Item 15',
      'Item 14',
      'Item 13',
      'Item 12',
      'Item 11',
      'Item 10',
      'Item 1',
    ]);
  });

  it('should_note_truncation_only_when_the_catalog_has_more_than_was_loaded', () => {
    expect(shopResults(pageOf(generated(200), 250), view()).truncated).toEqual({
      shown: 200,
      total: 250,
    });
    expect(shopResults(pageOf(generated(200), 200), view()).truncated).toBeNull();
  });
});
