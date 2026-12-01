import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearCart, useCartCount, useCartQuantity, useCartStore } from './cart';

const mouse = { productId: 'SKU-001', name: 'Wireless Mouse', available: 10 };
const monitor = { productId: 'SKU-004', name: '27-inch Monitor', available: 5 };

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
});
