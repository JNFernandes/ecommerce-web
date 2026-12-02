import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearCart, useCartCount, useCartQuantity, useCartStore } from './cart';

const mouse = {
  productId: 'SKU-001',
  name: 'Wireless Mouse',
  available: 10,
  unitPrice: { amount: 24.99, currency: 'EUR' },
};
const monitor = {
  productId: 'SKU-004',
  name: '27-inch Monitor',
  available: 5,
  unitPrice: { amount: 229, currency: 'EUR' },
};

afterEach(() => {
  clearCart();
});

describe('cart store', () => {
  it('should_start_empty', () => {
    expect(useCartStore.getState().lines).toEqual([]);
    expect(useCartStore.getState().lastAdd).toBeNull();
  });

  it('should_return_added_with_a_token_and_record_the_last_add', () => {
    const result = useCartStore.getState().add(mouse, 2);
    expect(result).toEqual({ status: 'added', added: 2, token: expect.any(Number) as number });
    const { lastAdd, lines } = useCartStore.getState();
    expect(lines).toEqual([{ ...mouse, quantity: 2 }]);
    expect(lastAdd).toEqual({ token: result.status === 'added' ? result.token : -1, before: [] });
  });

  it('should_return_full_and_unavailable_without_changing_the_cart', () => {
    const { add } = useCartStore.getState();
    add(monitor, 5);
    const before = useCartStore.getState();
    expect(add(monitor, 1)).toEqual({ status: 'full' });
    expect(add({ ...mouse, available: 0 }, 1)).toEqual({ status: 'unavailable' });
    expect(useCartStore.getState().lines).toBe(before.lines);
    expect(useCartStore.getState().lastAdd).toBe(before.lastAdd);
  });

  it('should_undo_the_last_add_back_to_the_exact_previous_lines', () => {
    const { add, undo } = useCartStore.getState();
    add(mouse, 1);
    const previous = useCartStore.getState().lines;
    const result = add(mouse, 2);
    if (result.status !== 'added') throw new Error('expected an add');
    undo(result.token);
    expect(useCartStore.getState().lines).toBe(previous);
    expect(useCartStore.getState().lastAdd).toBeNull();
  });

  it('should_ignore_a_stale_undo_token', () => {
    const { add, undo } = useCartStore.getState();
    const first = add(mouse, 1);
    add(monitor, 1);
    if (first.status !== 'added') throw new Error('expected an add');
    undo(first.token);
    expect(useCartStore.getState().lines).toEqual([
      { ...mouse, quantity: 1 },
      { ...monitor, quantity: 1 },
    ]);
  });

  it.each([
    [
      'setQuantity',
      () => {
        useCartStore.getState().setQuantity('SKU-001', 3);
      },
    ],
    [
      'remove',
      () => {
        useCartStore.getState().remove('SKU-001');
      },
    ],
    [
      'clear',
      () => {
        useCartStore.getState().clear();
      },
    ],
  ])('should_forget_the_last_add_after_%s', (_name, change) => {
    const result = useCartStore.getState().add(mouse, 1);
    change();
    expect(useCartStore.getState().lastAdd).toBeNull();
    if (result.status !== 'added') throw new Error('expected an add');
    const lines = useCartStore.getState().lines;
    useCartStore.getState().undo(result.token);
    expect(useCartStore.getState().lines).toBe(lines);
  });

  it('should_set_quantities_and_remove_lines', () => {
    const { add, setQuantity, remove } = useCartStore.getState();
    add(mouse, 1);
    add(monitor, 1);
    setQuantity('SKU-004', 9);
    expect(useCartStore.getState().lines[1]?.quantity).toBe(5);
    remove('SKU-001');
    expect(useCartStore.getState().lines).toEqual([{ ...monitor, quantity: 5 }]);
  });

  it('should_empty_the_cart_with_clear_cart', () => {
    useCartStore.getState().add(mouse, 1);
    clearCart();
    expect(useCartStore.getState().lines).toEqual([]);
  });

  it('should_expose_the_unit_count_and_one_products_quantity', () => {
    const count = renderHook(() => useCartCount());
    const quantity = renderHook(() => useCartQuantity('SKU-004'));
    expect(count.result.current).toBe(0);
    act(() => {
      useCartStore.getState().add(mouse, 2);
      useCartStore.getState().add(monitor, 3);
    });
    expect(count.result.current).toBe(5);
    expect(quantity.result.current).toBe(3);
  });

  it('should_never_write_the_cart_to_browser_storage', () => {
    useCartStore.getState().add(mouse, 1);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  describe('owner', () => {
    it('should_keep_a_visitor_cart_when_a_customer_signs_in', () => {
      useCartStore.getState().add(mouse, 2);
      expect(useCartStore.getState().owner).toBeNull();
      useCartStore.getState().claim('user-fake-1');
      expect(useCartStore.getState().owner).toBe('user-fake-1');
      expect(useCartStore.getState().lines).toEqual([{ ...mouse, quantity: 2 }]);
    });

    it('should_keep_the_cart_when_the_same_customer_signs_in_again', () => {
      const { add, claim } = useCartStore.getState();
      claim('user-fake-1');
      add(mouse, 1);
      add(monitor, 3);
      const lines = useCartStore.getState().lines;
      claim('user-fake-1');
      expect(useCartStore.getState().lines).toBe(lines);
      expect(useCartStore.getState().owner).toBe('user-fake-1');
    });

    it('should_clear_the_cart_when_another_customer_signs_in', () => {
      const { add, claim } = useCartStore.getState();
      claim('user-fake-1');
      const result = add(mouse, 1);
      claim('user-fake-2');
      expect(useCartStore.getState().lines).toEqual([]);
      expect(useCartStore.getState().lastAdd).toBeNull();
      expect(useCartStore.getState().owner).toBe('user-fake-2');
      if (result.status === 'added') useCartStore.getState().undo(result.token);
      expect(useCartStore.getState().lines).toEqual([]);
    });

    it('should_forget_the_owner_when_cleared', () => {
      useCartStore.getState().claim('user-fake-1');
      useCartStore.getState().add(mouse, 1);
      clearCart();
      expect(useCartStore.getState().owner).toBeNull();
      expect(useCartStore.getState().lines).toEqual([]);
    });
  });
});

describe('cart store empty', () => {
  it('should_empty_the_lines_and_keep_the_owner', () => {
    useCartStore.getState().claim('user-fake-1');
    useCartStore.getState().add(mouse, 2);
    useCartStore.getState().empty();
    expect(useCartStore.getState()).toMatchObject({
      lines: [],
      lastAdd: null,
      owner: 'user-fake-1',
    });
  });
});

describe('cart store applyStock', () => {
  it('should_lower_a_quantity_above_the_stock_and_return_the_change', () => {
    useCartStore.getState().add(mouse, 8);
    const changes = useCartStore.getState().applyStock([
      {
        productId: 'SKU-001',
        kind: 'found',
        product: {
          name: 'Wireless Mouse',
          availableQuantity: 3,
          unitPrice: { amount: 24.99, currency: 'EUR' },
        },
      },
    ]);
    expect(changes).toEqual([
      { kind: 'quantityLowered', productId: 'SKU-001', name: 'Wireless Mouse', from: 8, to: 3 },
    ]);
    expect(useCartStore.getState().lines).toEqual([{ ...mouse, available: 3, quantity: 3 }]);
    expect(useCartStore.getState().lastAdd).toBeNull();
  });

  it('should_keep_the_lines_and_the_undo_when_nothing_changed', () => {
    useCartStore.getState().add(mouse, 2);
    const before = useCartStore.getState();
    const changes = before.applyStock([
      {
        productId: 'SKU-001',
        kind: 'found',
        product: {
          name: 'Wireless Mouse',
          availableQuantity: 10,
          unitPrice: { amount: 24.99, currency: 'EUR' },
        },
      },
    ]);
    expect(changes).toEqual([]);
    expect(useCartStore.getState().lines).toBe(before.lines);
    expect(useCartStore.getState().lastAdd).toBe(before.lastAdd);
  });

  it('should_never_store_a_vanished_products_state', () => {
    useCartStore.getState().add(monitor, 4);
    const before = useCartStore.getState().lines;
    expect(useCartStore.getState().applyStock([{ productId: 'SKU-004', kind: 'gone' }])).toEqual(
      [],
    );
    expect(useCartStore.getState().lines).toBe(before);
  });

  it('should_keep_every_quantity_within_one_and_the_known_stock', () => {
    useCartStore.getState().add(mouse, 9);
    useCartStore.getState().add(monitor, 5);
    useCartStore.getState().applyStock([
      {
        productId: 'SKU-001',
        kind: 'found',
        product: {
          name: 'Wireless Mouse',
          availableQuantity: 1,
          unitPrice: { amount: 24.99, currency: 'EUR' },
        },
      },
      {
        productId: 'SKU-004',
        kind: 'found',
        product: {
          name: '27-inch Monitor',
          availableQuantity: 0,
          unitPrice: { amount: 229, currency: 'EUR' },
        },
      },
    ]);
    for (const line of useCartStore.getState().lines) {
      expect(line.quantity).toBeGreaterThanOrEqual(1);
      expect(line.quantity).toBeLessThanOrEqual(line.available);
    }
  });
});
