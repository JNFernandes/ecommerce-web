import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RecheckResult } from '@/shared/lib/cart';
import { formatMoney } from '@/shared/lib/money';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import {
  inventoryHandlers,
  inventoryUrls,
  withOtherCurrency,
  withPrice,
  withProductGone,
  withStock,
  withStockFailure,
} from '@/shared/test/handlers/inventory';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { useCart } from './useCart';

const eur = (amount: number) => ({ amount, currency: 'EUR' });

const mouse = {
  productId: 'SKU-001',
  name: 'Wireless Mouse',
  available: 10,
  unitPrice: { amount: 24.99, currency: 'EUR' },
};
const hub = {
  productId: 'SKU-003',
  name: 'USB-C Hub',
  available: 100,
  unitPrice: { amount: 19.99, currency: 'EUR' },
};
const monitor = {
  productId: 'SKU-004',
  name: '27-inch Monitor',
  available: 5,
  unitPrice: { amount: 229, currency: 'EUR' },
};

beforeEach(() => {
  server.use(...inventoryHandlers);
});

afterEach(() => {
  clearCart();
  useUiStore.getState().clearCheckoutNotice();
  server.events.removeAllListeners();
});

function fill(...items: (typeof mouse)[]): void {
  for (const item of items) useCartStore.getState().add(item, 2);
}

function renderCart() {
  const client = createTestQueryClient();
  return renderHook(() => useCart(), { wrapper: queryWrapper(client) });
}

type Rendered = ReturnType<typeof renderCart>;

async function settled(view: Rendered): Promise<void> {
  await waitFor(() => {
    expect(view.result.current.checking).toBe(false);
  });
}

describe('useCart', () => {
  describe('store behaviour', () => {
    it('should_be_empty_without_lines', () => {
      const { result } = renderCart();
      expect(result.current.status).toBe('empty');
      expect(result.current.lines).toEqual([]);
      expect(result.current.announcement).toBe('');
      expect(result.current.checkout).toMatchObject({
        items: [],
        estimate: null,
        readiness: { kind: 'empty' },
      });
    });

    it('should_be_ready_with_the_lines_from_the_store_while_checking', () => {
      fill(mouse, monitor);
      const { result } = renderCart();
      expect(result.current.status).toBe('ready');
      expect(result.current.checking).toBe(true);
      expect(result.current.lines.map((l) => l.line.productId)).toEqual(['SKU-001', 'SKU-004']);
      expect(result.current.lines.map((l) => l.availability)).toEqual(['checking', 'checking']);
      expect(result.current.checkout.items).toEqual([
        { productId: 'SKU-001', name: 'Wireless Mouse', quantity: 2, unitPrice: eur(24.99) },
        { productId: 'SKU-004', name: '27-inch Monitor', quantity: 2, unitPrice: eur(229) },
      ]);
      expect(result.current.checkout.estimate).toEqual(eur(507.98));
      expect(result.current.checkout.readiness).toEqual({ kind: 'checking' });
    });

    it('should_set_the_quantity_and_announce_it', () => {
      fill(mouse);
      const { result } = renderCart();
      act(() => {
        result.current.setQuantity('SKU-001', 4);
      });
      expect(result.current.lines[0]?.line.quantity).toBe(4);
      expect(result.current.announcement).toBe(
        `Quantity of Wireless Mouse set to 4. Estimated subtotal ${formatMoney(eur(99.96))}.`,
      );
    });

    it.each<[number, number]>([
      [7, 5],
      [0, 1],
      [-3, 1],
      [2.6, 3],
    ])('should_clamp_a_quantity_of_%s_to_%s', (quantity, expected) => {
      useCartStore.getState().add(monitor, 2);
      const { result } = renderCart();
      act(() => {
        result.current.setQuantity('SKU-004', quantity);
      });
      expect(result.current.lines[0]?.line.quantity).toBe(expected);
      expect(result.current.announcement).toBe(
        `Quantity of 27-inch Monitor set to ${String(expected)}. Estimated subtotal ${formatMoney(eur(229 * expected))}.`,
      );
    });

    it('should_announce_nothing_when_the_quantity_does_not_change', () => {
      fill(mouse);
      const { result } = renderCart();
      act(() => {
        result.current.setQuantity('SKU-001', 2);
        result.current.setQuantity('SKU-001', Number.NaN);
        result.current.setQuantity('SKU-404', 3);
      });
      expect(result.current.announcement).toBe('');
      expect(result.current.lines[0]?.line.quantity).toBe(2);
    });

    it('should_remove_a_line_announce_it_and_return_the_next_line', () => {
      fill(mouse, hub, monitor);
      const { result } = renderCart();
      let focus: string | null = null;
      act(() => {
        focus = result.current.remove('SKU-003');
      });
      expect(focus).toBe('SKU-004');
      expect(result.current.lines.map((l) => l.line.productId)).toEqual(['SKU-001', 'SKU-004']);
      expect(result.current.announcement).toBe('USB-C Hub removed.');
    });

    it('should_return_the_previous_line_after_removing_the_last_one', () => {
      fill(mouse, monitor);
      const { result } = renderCart();
      let focus: string | null = null;
      act(() => {
        focus = result.current.remove('SKU-004');
      });
      expect(focus).toBe('SKU-001');
    });

    it('should_announce_an_empty_cart_and_return_null_after_the_only_line', () => {
      fill(mouse);
      const { result } = renderCart();
      let focus: string | null = 'unset';
      act(() => {
        focus = result.current.remove('SKU-001');
      });
      expect(focus).toBeNull();
      expect(result.current.status).toBe('empty');
      expect(result.current.announcement).toBe('Wireless Mouse removed. Your cart is empty.');
    });

    it('should_ignore_removing_an_unknown_product', () => {
      fill(mouse);
      const { result } = renderCart();
      let focus: string | null = 'unset';
      act(() => {
        focus = result.current.remove('SKU-404');
      });
      expect(focus).toBeNull();
      expect(result.current.lines).toHaveLength(1);
      expect(result.current.announcement).toBe('');
    });
  });

  describe('stock revalidation', () => {
    it('should_be_ready_once_every_line_is_checked_and_available', async () => {
      fill(mouse, monitor);
      const view = renderCart();
      await settled(view);
      expect(view.result.current.lines.map((l) => [l.availability, l.badge])).toEqual([
        ['available', null],
        ['low', { kind: 'low', count: 5 }],
      ]);
      expect(view.result.current.checkout.readiness).toEqual({ kind: 'ready' });
      expect(view.result.current.notices).toEqual([]);
      expect(view.result.current.stockError).toBeNull();
    });

    it('should_lower_the_quantity_once_and_announce_the_notice_once', async () => {
      useCartStore.getState().add(mouse, 8);
      server.use(withStock('SKU-001', 3));
      const view = renderCart();
      await settled(view);
      const text = 'Only 3 of Wireless Mouse left, so we lowered your quantity from 8.';
      expect(view.result.current.notices.map((n) => n.text)).toEqual([text]);
      expect(view.result.current.announcement).toBe(text);
      expect(view.result.current.lines[0]).toMatchObject({
        line: { quantity: 3, available: 3 },
        availability: 'reduced',
        badge: { kind: 'low', count: 3 },
      });
      view.rerender();
      view.rerender();
      expect(view.result.current.notices).toHaveLength(1);
      expect(useCartStore.getState().lines[0]?.quantity).toBe(3);
    });

    it('should_remove_a_notice_when_dismissed', async () => {
      useCartStore.getState().add(mouse, 8);
      server.use(withStock('SKU-001', 3));
      const view = renderCart();
      await waitFor(() => {
        expect(view.result.current.notices).toHaveLength(1);
      });
      const [notice] = view.result.current.notices;
      act(() => {
        view.result.current.dismissNotice(notice?.id ?? '');
      });
      expect(view.result.current.notices).toEqual([]);
      expect(view.result.current.lines[0]?.availability).toBe('low');
    });

    it('should_show_a_vanished_product_as_unavailable_without_storing_it', async () => {
      fill(mouse, monitor);
      server.use(withProductGone('SKU-004'));
      const before = useCartStore.getState().lines;
      const view = renderCart();
      await settled(view);
      expect(view.result.current.lines[1]).toMatchObject({
        availability: 'unavailable',
        badge: { kind: 'gone' },
      });
      expect(useCartStore.getState().lines).toBe(before);
      expect(view.result.current.checkout.items.map((i) => i.productId)).toEqual(['SKU-001']);
      expect(view.result.current.checkout.readiness).toEqual({
        kind: 'blocked',
        reasons: ['unavailable'],
      });
    });

    it('should_show_a_sold_out_product_as_unavailable', async () => {
      fill(monitor);
      server.use(withStock('SKU-004', 0));
      const view = renderCart();
      await settled(view);
      expect(view.result.current.lines[0]?.availability).toBe('unavailable');
      expect(useCartStore.getState().lines[0]).toMatchObject({ quantity: 2, available: 5 });
    });

    it('should_block_on_a_failed_check_and_retry_only_the_failed_lines', async () => {
      fill(mouse, monitor);
      server.use(withStockFailure('SKU-004', 500, { 'X-Request-Id': 'req-fake-1' }));
      const view = renderCart();
      await settled(view);
      expect(view.result.current.lines[1]).toMatchObject({
        availability: 'unknown',
        badge: { kind: 'unknown' },
      });
      expect(view.result.current.stockError).toEqual({ requestId: 'req-fake-1' });
      expect(view.result.current.checkout.readiness).toEqual({
        kind: 'blocked',
        reasons: ['unknown'],
      });

      const seen: string[] = [];
      server.events.on('request:start', ({ request }) => {
        seen.push(new URL(request.url).pathname);
      });
      server.use(withStock('SKU-004', 5));
      act(() => {
        view.result.current.retryStock();
      });
      await waitFor(() => {
        expect(view.result.current.checkout.readiness).toEqual({ kind: 'ready' });
      });
      expect(seen).toEqual(['/api/inventory/products/SKU-004']);
      expect(view.result.current.stockError).toBeNull();
    });

    it('should_recheck_unchanged_with_the_fresh_input', async () => {
      fill(mouse);
      const view = renderCart();
      await settled(view);
      let outcome: RecheckResult | undefined;
      await act(async () => {
        outcome = await view.result.current.checkout.recheck();
      });
      expect(outcome).toMatchObject({
        kind: 'unchanged',
        input: {
          items: [
            { productId: 'SKU-001', name: 'Wireless Mouse', quantity: 2, unitPrice: eur(24.99) },
          ],
          estimate: eur(49.98),
          readiness: { kind: 'ready' },
        },
      });
    });

    it('should_recheck_changed_when_a_quantity_was_lowered', async () => {
      useCartStore.getState().add(mouse, 4);
      const view = renderCart();
      await settled(view);
      server.use(withStock('SKU-001', 1));
      let outcome: RecheckResult | undefined;
      await act(async () => {
        outcome = await view.result.current.checkout.recheck();
      });
      expect(outcome).toEqual({ kind: 'changed' });
      expect(useCartStore.getState().lines[0]?.quantity).toBe(1);
      await waitFor(() => {
        expect(view.result.current.notices).toHaveLength(1);
      });
    });

    it('should_recheck_blocked_when_a_product_vanished', async () => {
      fill(mouse);
      const view = renderCart();
      await settled(view);
      server.use(withProductGone('SKU-001'));
      let outcome: RecheckResult | undefined;
      await act(async () => {
        outcome = await view.result.current.checkout.recheck();
      });
      expect(outcome).toEqual({ kind: 'blocked' });
    });
  });

  describe('prices', () => {
    it('should_hand_priced_items_and_the_estimate_of_the_orderable_lines', async () => {
      fill(mouse, monitor, hub);
      server.use(withProductGone('SKU-003'));
      const view = renderCart();
      await settled(view);
      expect(view.result.current.checkout.items.map((i) => [i.productId, i.unitPrice])).toEqual([
        ['SKU-001', eur(24.99)],
        ['SKU-004', eur(229)],
      ]);
      expect(view.result.current.checkout.estimate).toEqual(eur(507.98));
    });

    it('should_show_a_price_change_once_and_recheck_changed', async () => {
      fill(mouse);
      server.use(withPrice('SKU-001', eur(19.99)));
      const view = renderCart();
      await settled(view);
      const text = `The price of Wireless Mouse changed from ${formatMoney(eur(24.99))} to ${formatMoney(eur(19.99))}.`;
      expect(view.result.current.notices).toMatchObject([{ kind: 'priceChanged', text }]);
      expect(view.result.current.announcement).toBe(text);
      expect(view.result.current.lines[0]?.availability).toBe('available');
      expect(useCartStore.getState().lines[0]?.unitPrice).toEqual(eur(19.99));
      view.rerender();
      expect(view.result.current.notices).toHaveLength(1);

      server.use(withPrice('SKU-001', eur(21)));
      let outcome: RecheckResult | undefined;
      await act(async () => {
        outcome = await view.result.current.checkout.recheck();
      });
      expect(outcome).toEqual({ kind: 'changed' });
      await waitFor(() => {
        expect(view.result.current.notices.map((n) => n.text)).toEqual([
          `The price of Wireless Mouse changed from ${formatMoney(eur(19.99))} to ${formatMoney(eur(21))}.`,
        ]);
      });
    });

    it('should_keep_a_lowered_quantity_and_a_price_change_as_two_notices', async () => {
      useCartStore.getState().add(mouse, 8);
      server.use(
        http.get(inventoryUrls.product, () =>
          HttpResponse.json({
            id: 'SKU-001',
            name: 'Wireless Mouse',
            availableQuantity: 3,
            price: eur(19.99),
          }),
        ),
      );
      const view = renderCart();
      await settled(view);
      expect(view.result.current.notices.map((n) => n.kind)).toEqual([
        'priceChanged',
        'quantityLowered',
      ]);
      expect(view.result.current.lines[0]?.availability).toBe('reduced');
    });

    it('should_block_a_line_whose_price_vanished', async () => {
      fill(mouse, monitor);
      server.use(withPrice('SKU-004', null));
      const view = renderCart();
      await settled(view);
      expect(view.result.current.notices).toEqual([]);
      expect(view.result.current.lines[1]?.line.unitPrice).toBeNull();
      expect(view.result.current.checkout.readiness).toEqual({
        kind: 'blocked',
        reasons: ['priceMissing'],
      });
      expect(view.result.current.checkout.items.map((i) => i.productId)).toEqual(['SKU-001']);
      expect(view.result.current.checkout.estimate).toEqual(eur(49.98));
    });

    it('should_give_no_estimate_for_mixed_currencies', async () => {
      fill(mouse, monitor);
      server.use(withOtherCurrency('SKU-004'));
      const view = renderCart();
      await settled(view);
      expect(view.result.current.mixedCurrency).toBe(true);
      expect(view.result.current.checkout.estimate).toBeNull();
      expect(view.result.current.checkout.readiness).toEqual({
        kind: 'blocked',
        reasons: ['mixedCurrency'],
      });
    });

    it('should_announce_the_quantity_without_a_subtotal_when_there_is_no_estimate', () => {
      useCartStore.getState().add({ ...mouse, unitPrice: null }, 1);
      const { result } = renderCart();
      act(() => {
        result.current.setQuantity('SKU-001', 3);
      });
      expect(result.current.announcement).toBe('Quantity of Wireless Mouse set to 3.');
    });
  });

  describe('unconfirmed order notice', () => {
    it('should_show_the_notice_set_by_the_checkout_until_dismissed', () => {
      fill(mouse);
      const { result } = renderCart();
      expect(result.current.unconfirmedOrder).toBe(false);
      act(() => {
        useUiStore.getState().setCheckoutNotice({ kind: 'unconfirmed' });
      });
      expect(result.current.unconfirmedOrder).toBe(true);
      act(() => {
        result.current.dismissUnconfirmedOrder();
      });
      expect(result.current.unconfirmedOrder).toBe(false);
      expect(useUiStore.getState().checkoutNotice).toBeNull();
    });
  });
});
