import { describe, expect, it } from 'vitest';
import { canAdd, LOW_STOCK_THRESHOLD, stockStateOf, type StockState } from './stock';

describe('stockStateOf', () => {
  it.each([100, 6])('should_be_in_stock_for_%s', (quantity) => {
    expect(stockStateOf(quantity)).toEqual({ kind: 'inStock' });
  });

  it.each([5, 1])('should_be_low_with_the_count_for_%s', (quantity) => {
    expect(stockStateOf(quantity)).toEqual({ kind: 'low', count: quantity });
  });

  it('should_be_sold_out_for_0', () => {
    expect(stockStateOf(0)).toEqual({ kind: 'soldOut' });
  });

  it.each([-1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'should_be_unknown_for_%s',
    (quantity) => {
      expect(stockStateOf(quantity)).toEqual({ kind: 'unknown' });
    },
  );

  it.each([-1, 0, 1, 5, 6, 2.5, Number.NaN])('should_never_derive_gone_from_%s', (quantity) => {
    expect(stockStateOf(quantity).kind).not.toBe('gone');
  });

  it('should_use_5_as_the_low_stock_threshold', () => {
    expect(LOW_STOCK_THRESHOLD).toBe(5);
  });
});

describe('canAdd', () => {
  it.each<[StockState, boolean]>([
    [{ kind: 'inStock' }, true],
    [{ kind: 'low', count: 2 }, true],
    [{ kind: 'soldOut' }, false],
    [{ kind: 'unknown' }, false],
    [{ kind: 'gone' }, false],
  ])('should_allow_adding_for_%j_only_when_available', (state, expected) => {
    expect(canAdd(state)).toBe(expected);
  });
});
