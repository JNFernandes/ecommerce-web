import { describe, expect, it } from 'vitest';
import {
  addToLines,
  countOf,
  quantityOf,
  removeLine,
  setLineQuantity,
  type CartItem,
  type CartLine,
} from './cart';

const mouse: CartItem = { productId: 'SKU-001', name: 'Wireless Mouse', available: 10 };
const monitor: CartItem = { productId: 'SKU-004', name: '27-inch Monitor', available: 5 };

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
    const renamed: CartItem = { productId: 'SKU-001', name: 'Mouse (wireless)', available: 12 };
    const outcome = addToLines([line(mouse, 10)], renamed, 1);
    expect(outcome.lines).toEqual([line(renamed, 11)]);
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
          const outcome = addToLines(lines, { productId, name: productId, available }, 1 + pick(6));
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
