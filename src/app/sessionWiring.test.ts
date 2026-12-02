import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearCart, useCartStore } from '@/shared/store/cart';
import type { EndReason } from '@/shared/store/session';
import {
  endTestSession,
  resetSession,
  startTestSession,
  testCustomerProfile,
} from '@/shared/test/session';
import { wireSession } from './sessionWiring';

const mouse = {
  productId: 'SKU-001',
  name: 'Wireless Mouse',
  available: 10,
  unitPrice: { amount: 24.99, currency: 'EUR' },
};

let queryClient: QueryClient;
let unwire: () => void;

beforeEach(() => {
  queryClient = new QueryClient();
  unwire = wireSession(queryClient);
});

afterEach(() => {
  unwire();
  resetSession();
  clearCart();
});

describe('wireSession', () => {
  it.each<EndReason>(['signedOut', 'unauthorized', 'expired'])(
    'should_clear_the_query_cache_when_the_session_ends_with_%s',
    (reason) => {
      startTestSession();
      queryClient.setQueryData(['orders', 'placed', 'x'], { order: null });
      endTestSession(reason);
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
    },
  );

  it('should_clear_the_cart_on_sign_out', () => {
    startTestSession();
    useCartStore.getState().add(mouse, 2);
    endTestSession('signedOut');
    expect(useCartStore.getState().lines).toEqual([]);
    expect(useCartStore.getState().owner).toBeNull();
  });

  it.each<EndReason>(['unauthorized', 'expired'])('should_keep_the_cart_on_%s', (reason) => {
    startTestSession();
    useCartStore.getState().add(mouse, 2);
    endTestSession(reason);
    expect(useCartStore.getState().lines).toEqual([{ ...mouse, quantity: 2 }]);
    expect(useCartStore.getState().owner).toBe(testCustomerProfile.userId);
  });

  it('should_claim_the_cart_for_the_user_who_signs_in', () => {
    useCartStore.getState().add(mouse, 1);
    startTestSession();
    expect(useCartStore.getState().owner).toBe(testCustomerProfile.userId);
    expect(useCartStore.getState().lines).toEqual([{ ...mouse, quantity: 1 }]);
  });

  it('should_empty_the_cart_when_another_user_signs_in_after_an_expiry', () => {
    startTestSession();
    useCartStore.getState().add(mouse, 1);
    endTestSession('expired');
    startTestSession({ ...testCustomerProfile, userId: 'user-fake-2' });
    expect(useCartStore.getState().lines).toEqual([]);
    expect(useCartStore.getState().owner).toBe('user-fake-2');
  });

  it('should_stop_reacting_once_unwired', () => {
    unwire();
    startTestSession();
    useCartStore.getState().add(mouse, 1);
    endTestSession('signedOut');
    expect(useCartStore.getState().lines).toEqual([{ ...mouse, quantity: 1 }]);
    unwire = () => undefined;
  });
});
