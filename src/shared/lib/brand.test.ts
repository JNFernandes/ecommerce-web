import { describe, expect, it } from 'vitest';
import { BRAND, documentTitle } from './brand';

describe('brand', () => {
  it('should_name_the_product_parcel', () => {
    expect(BRAND).toBe('Parcel');
  });

  it('should_suffix_the_page_name_with_the_brand', () => {
    expect(documentTitle('Orders')).toBe('Orders | Parcel');
  });

  it('should_keep_an_item_part_in_the_page_name', () => {
    expect(documentTitle('Order 2EF4C203')).toBe('Order 2EF4C203 | Parcel');
  });
});
