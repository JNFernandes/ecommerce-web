import { describe, expect, it } from 'vitest';
import type { Money } from './money';
import {
  addToLines,
  checkoutReadiness,
  countOf,
  estimateOf,
  lineAvailability,
  quantityOf,
  reconcileLines,
  removeLine,
  setLineQuantity,
  type CartItem,
  type CartLine,
  type LineAvailability,
  type StockSnapshot,
} from './cart';

const eur = (amount: number) => ({ amount, currency: 'EUR' });
const mouse: CartItem = {
  productId: 'SKU-001',
  name: 'Wireless Mouse',
  available: 10,
  unitPrice: eur(24.99),
};
const monitor: CartItem = {
  productId: 'SKU-004',
  name: '27-inch Monitor',
  available: 5,
  unitPrice: eur(229),
};

function line(item: CartItem, quantity: number): CartLine {
  return { ...item, quantity };
}

describe('addToLines', () => {
  it('should_add_a_new_line_at_the_end', () => {
    const outcome = addToLines([line(mouse, 1)], monitor, 2);
    expect(outcome).toEqual({
      result: 'added',
      added: 2,
      lines: [line(mouse, 1), line(monitor, 2)],
    });
  });

  it('should_increment_an_existing_line', () => {
    const outcome = addToLines([line(mouse, 2)], mouse, 3);
    expect(outcome.result).toBe('added');
    expect(outcome.added).toBe(3);
    expect(outcome.lines).toEqual([line(mouse, 5)]);
  });

  it('should_cap_the_line_at_the_available_units', () => {
    const outcome = addToLines([line(monitor, 4)], monitor, 3);
    expect(outcome).toEqual({ result: 'added', added: 1, lines: [line(monitor, 5)] });
  });

  it('should_refresh_the_name_and_available_units_on_add', () => {
    const renamed: CartItem = { ...mouse, name: 'Mouse (wireless)', available: 12 };
    const outcome = addToLines([line(mouse, 10)], renamed, 1);
    expect(outcome.lines).toEqual([line(renamed, 11)]);
  });

  it('should_refresh_the_price_on_add', () => {
    const repriced: CartItem = { ...mouse, unitPrice: eur(19.99) };
    expect(addToLines([line(mouse, 2)], repriced, 1).lines).toEqual([line(repriced, 3)]);
  });

  it('should_refresh_the_price_of_a_full_line', () => {
    const repriced: CartItem = { ...monitor, unitPrice: null };
    const outcome = addToLines([line(monitor, 5)], repriced, 1);
    expect(outcome.result).toBe('full');
    expect(outcome.lines).toEqual([line(repriced, 5)]);
  });

  it('should_return_full_with_unchanged_lines_at_the_cap', () => {
    const lines = [line(monitor, 5)];
    const outcome = addToLines(lines, monitor, 1);
    expect(outcome).toEqual({ result: 'full', added: 0, lines });
    expect(outcome.lines).toBe(lines);
  });

  it('should_cap_an_existing_line_when_the_known_stock_drops', () => {
    const outcome = addToLines([line(mouse, 8)], { ...mouse, available: 6 }, 1);
    expect(outcome.result).toBe('full');
    expect(outcome.lines).toEqual([line({ ...mouse, available: 6 }, 6)]);
  });

  it.each([0, -1, 2.5, Number.NaN])(
    'should_return_unavailable_for_%s_available_units',
    (available) => {
      const lines = [line(mouse, 1)];
      const outcome = addToLines(lines, { ...monitor, available }, 1);
      expect(outcome).toEqual({ result: 'unavailable', added: 0, lines });
    },
  );

  it('should_add_one_unit_for_a_quantity_below_one', () => {
    expect(addToLines([], mouse, 0).lines).toEqual([line(mouse, 1)]);
  });
});

describe('setLineQuantity', () => {
  it('should_set_and_cap_the_quantity', () => {
    expect(setLineQuantity([line(monitor, 1)], 'SKU-004', 3)).toEqual([line(monitor, 3)]);
    expect(setLineQuantity([line(monitor, 1)], 'SKU-004', 9)).toEqual([line(monitor, 5)]);
  });

  it('should_round_the_quantity', () => {
    expect(setLineQuantity([line(monitor, 1)], 'SKU-004', 2.6)).toEqual([line(monitor, 3)]);
  });

  it.each([0, -2, 0.4])('should_remove_the_line_at_%s', (quantity) => {
    expect(setLineQuantity([line(mouse, 2), line(monitor, 1)], 'SKU-004', quantity)).toEqual([
      line(mouse, 2),
    ]);
  });

  it('should_ignore_an_unknown_product_or_a_non_number', () => {
    const lines = [line(mouse, 2)];
    expect(setLineQuantity(lines, 'SKU-999', 3)).toBe(lines);
    expect(setLineQuantity(lines, 'SKU-001', Number.NaN)).toBe(lines);
  });
});

describe('removeLine, countOf and quantityOf', () => {
  it('should_remove_only_the_named_line', () => {
    expect(removeLine([line(mouse, 2), line(monitor, 1)], 'SKU-001')).toEqual([line(monitor, 1)]);
  });

  it('should_count_units_across_lines', () => {
    expect(countOf([])).toBe(0);
    expect(countOf([line(mouse, 2), line(monitor, 3)])).toBe(5);
  });

  it('should_return_the_quantity_of_one_product_or_zero', () => {
    const lines = [line(mouse, 2)];
    expect(quantityOf(lines, 'SKU-001')).toBe(2);
    expect(quantityOf(lines, 'SKU-004')).toBe(0);
  });
});

describe('cart invariant (SC-004)', () => {
  /** Deterministic pseudo-random numbers (mulberry32), so a failure is reproducible. */
  function random(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    };
  }

  it('should_keep_every_line_between_1_and_its_available_units', () => {
    const next = random(42);
    const pick = (max: number) => Math.floor(next() * max);
    const ids = ['SKU-001', 'SKU-002', 'SKU-003'];
    for (let run = 0; run < 200; run++) {
      let lines: readonly CartLine[] = [];
      let undo: readonly CartLine[] | null = null;
      for (let step = 0; step < 30; step++) {
        const productId = ids[pick(ids.length)] ?? 'SKU-001';
        const action = pick(3);
        if (action === 0) {
          const available = [0, 1, 3, 5, 12, -1, 2.5][pick(7)] ?? 1;
          const item = { productId, name: productId, available, unitPrice: eur(1) };
          const outcome = addToLines(lines, item, 1 + pick(6));
          if (outcome.result === 'added') undo = lines;
          lines = outcome.lines;
        } else if (action === 1) {
          lines = setLineQuantity(lines, productId, pick(15) - 3 + next());
          undo = null;
        } else if (undo) {
          lines = undo;
          undo = null;
        }
        for (const cartLine of lines) {
          expect(Number.isInteger(cartLine.quantity)).toBe(true);
          expect(cartLine.quantity).toBeGreaterThanOrEqual(1);
          expect(cartLine.quantity).toBeLessThanOrEqual(cartLine.available);
        }
      }
    }
  });
});

function found(
  productId: string,
  availableQuantity: number,
  name = 'Wireless Mouse',
  unitPrice: Money | null = productId === 'SKU-004' ? eur(229) : eur(24.99),
): StockSnapshot {
  return { productId, kind: 'found', product: { name, availableQuantity, unitPrice } };
}

describe('reconcileLines', () => {
  it('should_lower_the_quantity_when_the_stock_dropped', () => {
    const outcome = reconcileLines([line(mouse, 8)], [found('SKU-001', 3)]);
    expect(outcome.lines).toEqual([{ ...mouse, available: 3, quantity: 3 }]);
    expect(outcome.changes).toEqual([
      { kind: 'quantityLowered', productId: 'SKU-001', name: 'Wireless Mouse', from: 8, to: 3 },
    ]);
  });

  it('should_update_a_renamed_product_and_report_it', () => {
    const outcome = reconcileLines([line(mouse, 2)], [found('SKU-001', 10, 'Silent Mouse')]);
    expect(outcome.lines).toEqual([{ ...mouse, name: 'Silent Mouse', quantity: 2 }]);
    expect(outcome.changes).toEqual([
      { kind: 'nameChanged', productId: 'SKU-001', from: 'Wireless Mouse', to: 'Silent Mouse' },
    ]);
  });

  it('should_use_the_new_name_in_a_lowered_quantity_change', () => {
    const outcome = reconcileLines([line(mouse, 8)], [found('SKU-001', 2, 'Silent Mouse')]);
    expect(outcome.changes).toContainEqual({
      kind: 'quantityLowered',
      productId: 'SKU-001',
      name: 'Silent Mouse',
      from: 8,
      to: 2,
    });
  });

  it('should_raise_the_known_stock_but_never_the_quantity', () => {
    const outcome = reconcileLines([line(mouse, 2)], [found('SKU-001', 40)]);
    expect(outcome.lines).toEqual([{ ...mouse, available: 40, quantity: 2 }]);
    expect(outcome.changes).toEqual([]);
  });

  it('should_update_a_changed_price_and_report_it', () => {
    const outcome = reconcileLines(
      [line(mouse, 2)],
      [found('SKU-001', 10, 'Wireless Mouse', eur(19.99))],
    );
    expect(outcome.lines).toEqual([{ ...mouse, unitPrice: eur(19.99), quantity: 2 }]);
    expect(outcome.changes).toEqual([
      {
        kind: 'priceChanged',
        productId: 'SKU-001',
        name: 'Wireless Mouse',
        from: eur(24.99),
        to: eur(19.99),
      },
    ]);
  });

  it('should_report_a_change_of_currency_as_a_price_change', () => {
    const usd = { amount: 24.99, currency: 'USD' };
    const outcome = reconcileLines([line(mouse, 2)], [found('SKU-001', 10, 'Wireless Mouse', usd)]);
    expect(outcome.changes).toEqual([
      {
        kind: 'priceChanged',
        productId: 'SKU-001',
        name: 'Wireless Mouse',
        from: eur(24.99),
        to: usd,
      },
    ]);
  });

  it('should_apply_a_vanished_price_without_a_change', () => {
    const outcome = reconcileLines(
      [line(mouse, 2)],
      [found('SKU-001', 10, 'Wireless Mouse', null)],
    );
    expect(outcome.lines).toEqual([{ ...mouse, unitPrice: null, quantity: 2 }]);
    expect(outcome.changes).toEqual([]);
  });

  it('should_apply_a_new_price_without_a_change', () => {
    const unpriced = { ...line(mouse, 2), unitPrice: null };
    const outcome = reconcileLines([unpriced], [found('SKU-001', 10)]);
    expect(outcome.lines).toEqual([line(mouse, 2)]);
    expect(outcome.changes).toEqual([]);
  });

  it('should_return_the_same_lines_when_nothing_changed', () => {
    const lines = [line(mouse, 2)];
    const outcome = reconcileLines(lines, [found('SKU-001', 10)]);
    expect(outcome.lines).toBe(lines);
    expect(outcome.changes).toEqual([]);
  });

  it.each<StockSnapshot>([
    { productId: 'SKU-001', kind: 'gone' },
    { productId: 'SKU-001', kind: 'failed', requestId: 'req-fake-1' },
    { productId: 'SKU-001', kind: 'pending' },
  ])('should_leave_the_line_untouched_for_a_$kind_read', (snapshot) => {
    const lines = [line(mouse, 4)];
    expect(reconcileLines(lines, [snapshot])).toEqual({ lines, changes: [] });
  });

  it.each([0, -1, 0.5, 2.5])('should_keep_the_quantity_for_an_unusable_stock_of_%s', (stock) => {
    const lines = [line(mouse, 4)];
    expect(reconcileLines(lines, [found('SKU-001', stock)]).lines).toBe(lines);
  });

  it('should_leave_lines_without_a_read_untouched', () => {
    const lines = [line(mouse, 2), line(monitor, 4)];
    const outcome = reconcileLines(lines, [found('SKU-004', 3, '27-inch Monitor')]);
    expect(outcome.lines).toEqual([line(mouse, 2), { ...monitor, available: 3, quantity: 3 }]);
  });
});

describe('lineAvailability', () => {
  it.each<[string, StockSnapshot | undefined, number, LineAvailability]>([
    ['no read yet', undefined, 2, 'checking'],
    ['a pending read', { productId: 'SKU-001', kind: 'pending' }, 2, 'checking'],
    ['plenty of stock', found('SKU-001', 10), 2, 'available'],
    ['stock equal to the quantity above 5', found('SKU-001', 6), 6, 'available'],
    ['1 to 5 units', found('SKU-001', 5), 2, 'low'],
    ['stock below the quantity', found('SKU-001', 3), 4, 'reduced'],
    ['zero stock', found('SKU-001', 0), 2, 'unavailable'],
    ['a negative stock', found('SKU-001', -3), 2, 'unavailable'],
    ['a non-whole stock below 1', found('SKU-001', 0.5), 2, 'unavailable'],
    ['a non-whole stock above 1', found('SKU-001', 2.5), 2, 'unknown'],
    ['a vanished product', { productId: 'SKU-001', kind: 'gone' }, 2, 'unavailable'],
    ['a failed read', { productId: 'SKU-001', kind: 'failed' }, 2, 'unknown'],
  ])('should_be_%s_for_%s', (_label, snapshot, quantity, expected) => {
    expect(lineAvailability(line(mouse, quantity), snapshot)).toBe(expected);
  });
});

describe('checkoutReadiness', () => {
  const lines = [line(mouse, 2), line(monitor, 1)];

  function states(...pairs: [string, LineAvailability][]): ReadonlyMap<string, LineAvailability> {
    return new Map(pairs);
  }

  it('should_be_empty_without_lines', () => {
    expect(checkoutReadiness([], states())).toEqual({ kind: 'empty' });
  });

  it('should_be_checking_while_a_line_has_no_settled_read', () => {
    expect(checkoutReadiness(lines, states(['SKU-001', 'available']))).toEqual({
      kind: 'checking',
    });
    expect(
      checkoutReadiness(lines, states(['SKU-001', 'available'], ['SKU-004', 'checking'])),
    ).toEqual({ kind: 'checking' });
  });

  it('should_be_ready_when_every_line_is_orderable', () => {
    expect(checkoutReadiness(lines, states(['SKU-001', 'low'], ['SKU-004', 'reduced']))).toEqual({
      kind: 'ready',
    });
  });

  it('should_be_blocked_by_an_unavailable_line', () => {
    expect(
      checkoutReadiness(lines, states(['SKU-001', 'unavailable'], ['SKU-004', 'checking'])),
    ).toEqual({ kind: 'blocked', reasons: ['unavailable'] });
  });

  it('should_be_blocked_by_a_failed_check', () => {
    expect(
      checkoutReadiness(lines, states(['SKU-001', 'available'], ['SKU-004', 'unknown'])),
    ).toEqual({ kind: 'blocked', reasons: ['unknown'] });
  });

  it('should_list_each_reason_once', () => {
    const three = [
      ...lines,
      line({ productId: 'SKU-003', name: 'USB-C Hub', available: 9, unitPrice: eur(19.99) }, 1),
    ];
    expect(
      checkoutReadiness(
        three,
        states(['SKU-001', 'unknown'], ['SKU-004', 'unavailable'], ['SKU-003', 'unavailable']),
      ),
    ).toEqual({ kind: 'blocked', reasons: ['unavailable', 'unknown'] });
  });

  it('should_be_blocked_by_a_line_without_a_price', () => {
    const unpriced = [line(mouse, 2), { ...line(monitor, 1), unitPrice: null }];
    expect(
      checkoutReadiness(unpriced, states(['SKU-001', 'available'], ['SKU-004', 'low'])),
    ).toEqual({ kind: 'blocked', reasons: ['priceMissing'] });
  });

  it('should_ignore_the_missing_price_of_an_unavailable_line', () => {
    const unpriced = [line(mouse, 2), { ...line(monitor, 1), unitPrice: null }];
    expect(
      checkoutReadiness(unpriced, states(['SKU-001', 'available'], ['SKU-004', 'unavailable'])),
    ).toEqual({ kind: 'blocked', reasons: ['unavailable'] });
  });

  it('should_be_blocked_by_mixed_currencies', () => {
    const mixed = [
      line(mouse, 2),
      { ...line(monitor, 1), unitPrice: { amount: 229, currency: 'USD' } },
    ];
    expect(checkoutReadiness(mixed, states(['SKU-001', 'available'], ['SKU-004', 'low']))).toEqual({
      kind: 'blocked',
      reasons: ['mixedCurrency'],
    });
  });

  it('should_list_every_reason_once_in_a_stable_order', () => {
    const all = [
      { ...line(mouse, 2), unitPrice: { amount: 24.99, currency: 'USD' } },
      line(monitor, 1),
      line({ productId: 'SKU-003', name: 'USB-C Hub', available: 9, unitPrice: null }, 1),
      line({ productId: 'SKU-002', name: 'Keyboard', available: 9, unitPrice: eur(1) }, 1),
    ];
    expect(
      checkoutReadiness(
        all,
        states(
          ['SKU-001', 'unknown'],
          ['SKU-004', 'available'],
          ['SKU-003', 'available'],
          ['SKU-002', 'unavailable'],
        ),
      ),
    ).toEqual({
      kind: 'blocked',
      reasons: ['unavailable', 'unknown', 'priceMissing', 'mixedCurrency'],
    });
  });
});

describe('estimateOf', () => {
  it('should_sum_the_lines_in_minor_units', () => {
    const hub: CartItem = {
      productId: 'SKU-003',
      name: 'USB-C Hub',
      available: 9,
      unitPrice: eur(19.99),
    };
    expect(estimateOf([line(hub, 3)])).toEqual(eur(59.97));
    expect(estimateOf([line(mouse, 2), line(monitor, 1), line(hub, 3)])).toEqual(eur(338.95));
  });

  it('should_not_drift_like_a_float_sum', () => {
    const dime: CartItem = { ...mouse, unitPrice: eur(0.1) };
    const fifth: CartItem = { ...monitor, unitPrice: eur(0.2) };
    expect(estimateOf([line(dime, 1), line(fifth, 1)])).toEqual(eur(0.3));
  });

  it('should_leave_out_lines_without_a_price', () => {
    expect(estimateOf([line(mouse, 2), { ...line(monitor, 1), unitPrice: null }])).toEqual(
      eur(49.98),
    );
  });

  it('should_give_no_estimate_without_priced_lines', () => {
    expect(estimateOf([])).toBeNull();
    expect(estimateOf([{ ...line(mouse, 1), unitPrice: null }])).toBeNull();
  });

  it('should_give_no_estimate_for_mixed_currencies', () => {
    const usd: CartItem = { ...monitor, unitPrice: { amount: 229, currency: 'USD' } };
    expect(estimateOf([line(mouse, 1), line(usd, 1)])).toBeNull();
  });
});
