import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation, type Location } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import { ORDERS_QUERY_ROOT, PLACE_ORDER_TIMEOUT_MS } from '@/shared/api/services/orders';
import type { CheckoutInput, RecheckResult } from '@/shared/lib/cart';
import { logger } from '@/shared/lib/logger';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import {
  PLACED_ORDER_ID,
  placeOrderHandlers,
  type RecordingHandler,
  untilRecorded,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import {
  resetSession,
  startTestSession,
  testAdminProfile,
  testCustomerProfile,
} from '@/shared/test/session';
import { useCheckout } from './useCheckout';

const eur = (amount: number) => ({ amount, currency: 'EUR' });
const mouse = {
  productId: 'SKU-001',
  name: 'Wireless Mouse',
  available: 10,
  unitPrice: eur(24.99),
};
const items = [
  { productId: 'SKU-001', name: 'Wireless Mouse', quantity: 2, unitPrice: eur(24.99) },
];

/** A ready cart whose re-check finds nothing changed (override any part). */
function readyCart(overrides: Partial<CheckoutInput> = {}): CheckoutInput {
  const input: CheckoutInput = {
    items,
    estimate: eur(49.98),
    readiness: { kind: 'ready' },
    recheck: vi.fn(() => Promise.resolve<RecheckResult>({ kind: 'unchanged', input })),
    ...overrides,
  };
  return input;
}

let location: Location | null = null;

function LocationProbe() {
  const current = useLocation();
  useEffect(() => {
    location = current;
  }, [current]);
  return null;
}

function renderCheckout(cart: CheckoutInput, client: QueryClient = createTestQueryClient()) {
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/cart']}>
          <Routes>
            <Route path="/cart" element={children} />
            <Route path="*" element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
  }
  return { ...renderHook(() => useCheckout(cart), { wrapper: Wrapper }), client };
}

function serve(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

let navigate: ReturnType<typeof vi.fn<(to: string) => Promise<void>>>;

beforeEach(() => {
  location = null;
  navigate = vi.fn<(to: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
  startTestSession();
  useCartStore.getState().add(mouse, 2);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetSession();
  clearCart();
  useUiStore.getState().clearCheckoutNotice();
});

describe('useCheckout', () => {
  describe('who and when', () => {
    it('should_allow_placing_a_ready_cart_for_a_customer', () => {
      const { result } = renderCheckout(readyCart());
      expect(result.current).toMatchObject({
        phase: 'idle',
        canPlace: true,
        blockedReason: null,
        failure: null,
      });
    });

    it.each<[string, CheckoutInput['readiness']]>([
      ['empty', { kind: 'empty' }],
      ['checking', { kind: 'checking' }],
    ])('should_not_allow_placing_while_the_cart_is_%s', (_label, readiness) => {
      const { result } = renderCheckout(readyCart({ readiness }));
      expect(result.current.canPlace).toBe(false);
      expect(result.current.blockedReason).toBeNull();
    });

    it('should_give_the_first_blocked_reason', () => {
      const { result } = renderCheckout(
        readyCart({ readiness: { kind: 'blocked', reasons: ['unknown', 'priceMissing'] } }),
      );
      expect(result.current.canPlace).toBe(false);
      expect(result.current.blockedReason).toBe('unknown');
    });

    it('should_not_allow_an_administrator_to_place_an_order', () => {
      resetSession();
      startTestSession(testAdminProfile);
      const { result } = renderCheckout(readyCart());
      expect(result.current.canPlace).toBe(false);
      expect(result.current.blockedReason).toBe('notCustomer');
    });

    it('should_not_allow_a_customer_role_without_a_customer_id', () => {
      resetSession();
      startTestSession({ ...testCustomerProfile, customerId: undefined });
      const { result } = renderCheckout(readyCart());
      expect(result.current.blockedReason).toBe('notCustomer');
    });

    it('should_ignore_place_order_when_it_cannot_place', async () => {
      const placed = serve(placeOrderHandlers.created());
      const cart = readyCart({ readiness: { kind: 'checking' } });
      const { result } = renderCheckout(cart);
      act(() => {
        result.current.placeOrder();
      });
      await act(() => Promise.resolve());
      expect(cart.recheck).not.toHaveBeenCalled();
      expect(placed.requests).toHaveLength(0);
    });
  });

  describe('placing', () => {
    it('should_send_one_request_for_two_synchronous_calls', async () => {
      const placed = serve(placeOrderHandlers.created());
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(location?.pathname).toBe(`/orders/placed/${PLACED_ORDER_ID}`);
      });
      expect(placed.requests).toHaveLength(1);
      expect(placed.requests[0]?.body).toEqual({
        items: [{ productId: 'SKU-001', quantity: 2, unitPrice: 24.99 }],
      });
    });

    it('should_empty_the_cart_invalidate_orders_and_open_the_placed_screen_on_201', async () => {
      serve(placeOrderHandlers.created());
      const client = createTestQueryClient();
      const invalidate = vi.spyOn(client, 'invalidateQueries');
      useUiStore.getState().setCheckoutNotice({ kind: 'unconfirmed' });
      useCartStore.getState().claim(testCustomerProfile.userId);
      const { result } = renderCheckout(readyCart(), client);
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(useCartStore.getState().lines).toEqual([]);
      });
      expect(location?.pathname).toBe(`/orders/placed/${PLACED_ORDER_ID}`);
      expect(location?.state).toEqual({ justPlaced: true, currency: 'EUR' });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ORDERS_QUERY_ROOT });
      expect(useUiStore.getState().checkoutNotice).toBeNull();
      expect(useCartStore.getState().owner).toBe(testCustomerProfile.userId);
    });

    it('should_send_nothing_and_say_so_when_the_recheck_finds_a_change', async () => {
      const placed = serve(placeOrderHandlers.created());
      const { result } = renderCheckout(
        readyCart({ recheck: vi.fn(() => Promise.resolve<RecheckResult>({ kind: 'changed' })) }),
      );
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(result.current.cartChanged).toBe(true);
      });
      expect(result.current.phase).toBe('idle');
      expect(placed.requests).toHaveLength(0);
      expect(useCartStore.getState().lines).toHaveLength(1);
    });

    it('should_send_nothing_when_the_recheck_finds_a_blocker', async () => {
      const placed = serve(placeOrderHandlers.created());
      const { result } = renderCheckout(
        readyCart({ recheck: vi.fn(() => Promise.resolve<RecheckResult>({ kind: 'blocked' })) }),
      );
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(result.current.cartChanged).toBe(true);
      });
      expect(placed.requests).toHaveLength(0);
    });

    it('should_send_the_rechecked_items', async () => {
      const placed = serve(placeOrderHandlers.created());
      const fresh = readyCart({
        items: [
          { productId: 'SKU-001', name: 'Wireless Mouse', quantity: 1, unitPrice: eur(24.99) },
        ],
      });
      const { result } = renderCheckout(
        readyCart({
          recheck: vi.fn(() => Promise.resolve<RecheckResult>({ kind: 'unchanged', input: fresh })),
        }),
      );
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(placed.requests).toHaveLength(1);
      });
      expect(placed.requests[0]?.body).toEqual({
        items: [{ productId: 'SKU-001', quantity: 1, unitPrice: 24.99 }],
      });
    });

    it('should_show_no_success_before_the_answer', async () => {
      const placed = serve(placeOrderHandlers.never());
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(placed.requests).toHaveLength(1);
      });
      expect(result.current.phase).toBe('placing');
      expect(result.current.canPlace).toBe(false);
      expect(useCartStore.getState().lines).toHaveLength(1);
      expect(location).toBeNull();
    });

    it('should_abort_and_leave_the_unconfirmed_notice_when_unmounted_while_placing', async () => {
      const placed = serve(placeOrderHandlers.never());
      const { result, unmount } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(placed.requests).toHaveLength(1);
      });
      unmount();
      expect(useUiStore.getState().checkoutNotice).toEqual({ kind: 'unconfirmed' });
      expect(useCartStore.getState().lines).toHaveLength(1);
    });

    it('should_leave_no_notice_when_unmounted_while_idle', () => {
      const { unmount } = renderCheckout(readyCart());
      unmount();
      expect(useUiStore.getState().checkoutNotice).toBeNull();
    });
  });

  describe('failures', () => {
    it.each<[keyof typeof placeOrderHandlers, string]>([
      ['badRequest', 'rejected'],
      ['tooLarge', 'rejected'],
      ['customerNotFound', 'accountNotReady'],
      ['rateLimited', 'busy'],
      ['unavailable', 'unavailable'],
      ['server', 'server'],
    ])('should_keep_the_cart_and_allow_again_after_%s', async (scenario, kind) => {
      const placed = serve(placeOrderHandlers[scenario]());
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(result.current.phase).toBe('failed');
      });
      expect(result.current.failure?.kind).toBe(kind);
      expect(result.current.canPlace).toBe(true);
      expect(placed.requests).toHaveLength(1);
      expect(useCartStore.getState().lines).toHaveLength(1);
      expect(location).toBeNull();
    });

    it('should_carry_the_reference_of_a_failure', async () => {
      serve(placeOrderHandlers.server());
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(result.current.failure).toEqual({ kind: 'server', requestId: 'req-fake-orders-1' });
      });
    });

    it('should_place_again_after_a_failure_with_a_new_request', async () => {
      const failed = serve(placeOrderHandlers.server());
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(result.current.phase).toBe('failed');
      });
      const placed = serve(placeOrderHandlers.created());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(location?.pathname).toBe(`/orders/placed/${PLACED_ORDER_ID}`);
      });
      expect(failed.requests).toHaveLength(1);
      expect(placed.requests).toHaveLength(1);
    });

    it('should_stay_disabled_after_a_403', async () => {
      serve(placeOrderHandlers.forbidden());
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(result.current.failure?.kind).toBe('notAllowed');
      });
      expect(result.current.canPlace).toBe(false);
    });

    it.each(['networkError', 'invalidCreated'] as const)(
      'should_call_a_%s_unconfirmed_until_acknowledged',
      async (scenario) => {
        const placed = serve(placeOrderHandlers[scenario]());
        const { result } = renderCheckout(readyCart());
        act(() => {
          result.current.placeOrder();
        });
        await waitFor(() => {
          expect(result.current.failure?.kind).toBe('unconfirmed');
        });
        expect(result.current.canPlace).toBe(false);
        expect(placed.requests).toHaveLength(1);
        expect(useCartStore.getState().lines).toHaveLength(1);
        act(() => {
          result.current.acknowledgeUnconfirmed();
        });
        expect(result.current).toMatchObject({ phase: 'idle', failure: null, canPlace: true });
      },
    );

    it('should_ignore_acknowledging_without_an_unconfirmed_failure', async () => {
      serve(placeOrderHandlers.server());
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(result.current.phase).toBe('failed');
      });
      act(() => {
        result.current.acknowledgeUnconfirmed();
      });
      expect(result.current.failure?.kind).toBe('server');
    });

    it('should_give_up_after_20_seconds_as_unconfirmed_with_one_request', async () => {
      const placed = serve(placeOrderHandlers.never());
      const { result } = renderCheckout(readyCart());
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      act(() => {
        result.current.placeOrder();
      });
      await act(async () => {
        await untilRecorded(placed.requests);
      });
      expect(placed.requests).toHaveLength(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(PLACE_ORDER_TIMEOUT_MS + 1);
      });
      expect(result.current.failure).toEqual({ kind: 'unconfirmed' });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(placed.requests).toHaveLength(1);
    });

    it('should_log_only_the_path_and_issue_count_for_an_invalid_created_answer', async () => {
      serve(placeOrderHandlers.invalidCreated());
      const calls: unknown[] = [];
      for (const level of ['debug', 'info', 'warn', 'error'] as const) {
        vi.spyOn(logger, level).mockImplementation((...args: unknown[]) => {
          calls.push(args);
        });
      }
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(result.current.failure?.kind).toBe('unconfirmed');
      });
      expect(calls).toContainEqual(['response failed validation', { path: '/orders', issues: 1 }]);
      const logged = JSON.stringify(calls);
      for (const secret of ['SKU-001', 'Wireless Mouse', 'fake-access-token', '24.99']) {
        expect(logged).not.toContain(secret);
      }
    });
  });

  describe('a 401 while placing', () => {
    it('should_leave_it_to_the_central_handler_and_keep_the_cart', async () => {
      const before = useCartStore.getState().lines;
      const placed = serve(placeOrderHandlers.unauthorized());
      const { result } = renderCheckout(readyCart());
      act(() => {
        result.current.placeOrder();
      });
      await waitFor(() => {
        expect(navigate).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(result.current.phase).toBe('idle');
      });
      expect(navigate.mock.calls[0]?.[0]).toMatch(/^\/sign-in/);
      expect(result.current.failure).toBeNull();
      expect(placed.requests).toHaveLength(1);
      expect(useCartStore.getState().lines).toBe(before);
    });
  });
});
