import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  ORDERS_QUERY_ROOT,
  placeOrder as sendOrder,
  type PlaceOrderItem,
} from '@/shared/api/services/orders';
import type { BlockedReason, CheckoutInput, CheckoutItem } from '@/shared/lib/cart';
import { useCartStore } from '@/shared/store/cart';
import { hasRole, useSession } from '@/shared/store/session';
import { useUiStore } from '@/shared/store/ui';
import { checkoutFailureOf, type CheckoutFailure } from '../lib/checkoutFailure';

/** Where a placement is (data-model.md "Checkout phase"). */
export type CheckoutPhase = 'idle' | 'checking' | 'placing' | 'failed';

/** Why Place order is disabled: a cart blocker, or an account that cannot order (research R12). */
export type CheckoutBlock = BlockedReason | 'notCustomer';

export interface UseCheckoutResult {
  readonly phase: CheckoutPhase;
  /** The cart is ready, the account is a customer, and nothing is in flight or unacknowledged. */
  readonly canPlace: boolean;
  /** The first reason Place order is blocked, for the sentence under the button. */
  readonly blockedReason: CheckoutBlock | null;
  readonly failure: CheckoutFailure | null;
  /** The re-check before sending found a change: nothing was sent. */
  readonly cartChanged: boolean;
  /** Places the order once; ignored unless `canPlace`. Never throws. */
  readonly placeOrder: () => void;
  /** After an `unconfirmed` failure, the customer has checked Orders: Place order works again. */
  readonly acknowledgeUnconfirmed: () => void;
}

/** Failures after which Place order stays disabled until something else happens. */
const LOCKING_FAILURES = new Set<CheckoutFailure['kind']>(['notAllowed', 'unconfirmed']);

function requestItems(items: readonly CheckoutItem[]): PlaceOrderItem[] {
  return items.map(({ productId, quantity, unitPrice }) => ({
    productId,
    quantity,
    unitPrice: unitPrice.amount,
  }));
}

/**
 * Places the cart as an order (research R7, R8, R12): a small state machine
 * `idle → checking → placing → (navigated | failed)`.
 *
 * - A synchronous latch, taken before anything is awaited, lets only one placement run, so a double
 *   click or a repeated Enter sends one request.
 * - The cart is re-checked first; if anything changed or is blocked, nothing is sent.
 * - Exactly one `POST /api/orders` (the mutation has `retry: 0`, and the client never retries a
 *   mutation), with its own abort controller and the 20 s timeout.
 * - Only after a validated `201`: the cart is cleared, the Orders queries are invalidated, and the
 *   placed screen opens with `{ justPlaced, currency }`. Every failure keeps the cart.
 * - Leaving the page mid-request aborts it and leaves the `unconfirmed` notice for the cart page.
 */
export function useCheckout(cart: CheckoutInput): UseCheckoutResult {
  const { profile } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<CheckoutPhase>('idle');
  const [failure, setFailure] = useState<CheckoutFailure | null>(null);
  const [cartChanged, setCartChanged] = useState(false);
  const latch = useRef(false);
  const inFlight = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  const mutation = useMutation({
    mutationFn: ({ items, signal }: { items: PlaceOrderItem[]; signal: AbortSignal }) =>
      sendOrder(items, { signal }),
    retry: 0,
  });
  const { mutateAsync } = mutation;

  useEffect(() => {
    mounted.current = true;
    const pending = inFlight;
    return () => {
      mounted.current = false;
      const controller = pending.current;
      if (!controller) return;
      // The outcome of an abandoned request is unknown: warn on the next cart visit.
      pending.current = null;
      useUiStore.getState().setCheckoutNotice({ kind: 'unconfirmed' });
      controller.abort();
    };
  }, []);

  const isCustomer = hasRole(profile, 'CUSTOMER') && Boolean(profile?.customerId);
  const settled =
    phase === 'idle' || (phase === 'failed' && !LOCKING_FAILURES.has(failure?.kind ?? 'server'));
  const canPlace = cart.readiness.kind === 'ready' && isCustomer && settled;

  let blockedReason: CheckoutBlock | null = null;
  if (!isCustomer) blockedReason = 'notCustomer';
  else if (cart.readiness.kind === 'blocked') blockedReason = cart.readiness.reasons[0] ?? null;

  // Read through a function: the flag changes while a request is awaited.
  const isMounted = (): boolean => mounted.current;

  const run = async (): Promise<void> => {
    const recheck = await cart.recheck().catch(() => ({ kind: 'changed' }) as const);
    if (!isMounted()) return;
    if (recheck.kind !== 'unchanged') {
      setCartChanged(true);
      setPhase('idle');
      latch.current = false;
      return;
    }
    const { items, estimate } = recheck.input;
    const controller = new AbortController();
    inFlight.current = controller;
    setPhase('placing');
    try {
      const { orderId } = await mutateAsync({
        items: requestItems(items),
        signal: controller.signal,
      });
      inFlight.current = null;
      const currency = estimate?.currency ?? items[0]?.unitPrice.currency ?? null;
      useUiStore.getState().clearCheckoutNotice();
      void queryClient.invalidateQueries({ queryKey: ORDERS_QUERY_ROOT });
      // Empty the cart (keeping its owner) once the placed screen shows, so it never flashes empty.
      // `replace`: the placed screen takes the cart's history entry, so Back never returns to the
      // review of an order already sent (specs/008 research R5, finding in docs/ui-audit.md).
      void Promise.resolve(
        navigate(`/orders/placed/${encodeURIComponent(orderId)}`, {
          replace: true,
          state: { justPlaced: true, currency },
        }),
      ).finally(() => {
        useCartStore.getState().empty();
      });
    } catch (error) {
      inFlight.current = null;
      if (!isMounted()) return;
      latch.current = false;
      const mapped = checkoutFailureOf(error);
      if (mapped === 'unauthorized') {
        // The central handler ends the session and sends the customer to sign in; the cart stays.
        setPhase('idle');
        return;
      }
      setFailure(mapped);
      setPhase('failed');
    }
  };

  const placeOrder = (): void => {
    if (latch.current || !canPlace) return;
    latch.current = true;
    setFailure(null);
    setCartChanged(false);
    setPhase('checking');
    void run();
  };

  const acknowledgeUnconfirmed = (): void => {
    if (failure?.kind !== 'unconfirmed') return;
    setFailure(null);
    setPhase('idle');
  };

  return {
    phase,
    canPlace,
    blockedReason,
    failure,
    cartChanged,
    placeOrder,
    acknowledgeUnconfirmed,
  };
}
