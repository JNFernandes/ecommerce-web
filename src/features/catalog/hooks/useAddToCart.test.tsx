import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Product } from '@/shared/api/services/inventory';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import { useAddToCart } from './useAddToCart';

const mouse: Product = {
  id: 'SKU-001',
  name: 'Wireless Mouse',
  availableQuantity: 10,
  price: { amount: 24.99, currency: 'EUR' },
};
const monitor: Product = {
  id: 'SKU-004',
  name: '27-inch Monitor',
  availableQuantity: 5,
  price: { amount: 229, currency: 'EUR' },
};

function toasts() {
  return useUiStore.getState().toasts;
}

afterEach(() => {
  clearCart();
  useUiStore.setState({ toasts: [] });
});

describe('useAddToCart', () => {
  it('should_add_and_push_an_added_to_cart_toast_with_undo', () => {
    const { result } = renderHook(() => useAddToCart());
    act(() => {
      result.current.addToCart(mouse);
    });
    expect(useCartStore.getState().lines).toEqual([
      {
        productId: 'SKU-001',
        name: 'Wireless Mouse',
        available: 10,
        quantity: 1,
        unitPrice: { amount: 24.99, currency: 'EUR' },
      },
    ]);
    expect(toasts()).toHaveLength(1);
    const toast = toasts()[0];
    expect(toast).toMatchObject({
      tone: 'success',
      group: 'cart-add',
      title: 'Added to cart',
      description: '1 × Wireless Mouse',
      action: { label: 'Undo' },
    });

    act(() => {
      toast?.action?.onAction();
    });
    expect(useCartStore.getState().lines).toEqual([]);
    expect(toasts()).toEqual([]);
  });

  it('should_add_the_chosen_quantity', () => {
    const { result } = renderHook(() => useAddToCart());
    act(() => {
      result.current.addToCart(monitor, 3);
    });
    expect(toasts()[0]?.description).toBe('3 × 27-inch Monitor');
  });

  it('should_say_all_units_are_in_the_cart_when_full', () => {
    const { result } = renderHook(() => useAddToCart());
    act(() => {
      result.current.addToCart(monitor, 5);
    });
    let outcome: ReturnType<typeof result.current.addToCart> | undefined;
    act(() => {
      outcome = result.current.addToCart(monitor);
    });
    expect(outcome).toEqual({ status: 'full' });
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]).toMatchObject({
      tone: 'neutral',
      group: 'cart-add',
      title: 'All available units of 27-inch Monitor are in your cart',
    });
    expect(toasts()[0]?.action).toBeUndefined();
  });

  it('should_keep_no_price_for_a_product_without_a_usable_price', () => {
    const { result } = renderHook(() => useAddToCart());
    act(() => {
      result.current.addToCart({ ...mouse, price: null });
      result.current.addToCart({ ...monitor, price: { amount: 0, currency: 'EUR' } });
    });
    expect(useCartStore.getState().lines.map((line) => line.unitPrice)).toEqual([null, null]);
  });

  it('should_refresh_the_price_when_the_product_is_added_again', () => {
    const { result } = renderHook(() => useAddToCart());
    act(() => {
      result.current.addToCart(mouse);
      result.current.addToCart({ ...mouse, price: { amount: 19.99, currency: 'EUR' } });
    });
    expect(useCartStore.getState().lines[0]?.unitPrice).toEqual({ amount: 19.99, currency: 'EUR' });
  });

  it('should_push_nothing_when_the_product_cannot_be_added', () => {
    const { result } = renderHook(() => useAddToCart());
    act(() => {
      result.current.addToCart({ ...mouse, availableQuantity: 0 });
    });
    expect(toasts()).toEqual([]);
    expect(useCartStore.getState().lines).toEqual([]);
  });

  it('should_keep_only_the_latest_toast_and_undo_only_the_latest_add', () => {
    const { result } = renderHook(() => useAddToCart());
    act(() => {
      result.current.addToCart(mouse);
      result.current.addToCart(mouse);
      result.current.addToCart(monitor);
    });
    expect(toasts()).toHaveLength(1);
    expect(toasts()[0]?.description).toBe('1 × 27-inch Monitor');
    act(() => {
      toasts()[0]?.action?.onAction();
    });
    expect(useCartStore.getState().lines).toEqual([
      {
        productId: 'SKU-001',
        name: 'Wireless Mouse',
        available: 10,
        quantity: 2,
        unitPrice: { amount: 24.99, currency: 'EUR' },
      },
    ]);
  });
});
