import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { adminKeys } from '@/features/admin/adminKeys';
import { useAssistantStore } from '@/shared/store/assistant';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { getSeenMarker, markFeedSeen, markOpened } from '@/shared/store/notificationsSeen';
import type { EndReason } from '@/shared/store/session';
import {
  endTestSession,
  testAdminProfile,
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

  it.each<EndReason>(['signedOut', 'unauthorized'])(
    'should_clear_admin_data_when_the_session_ends_with_%s',
    (reason) => {
      startTestSession(testAdminProfile);
      const usageKey = adminKeys.usage({ from: '2026-11-28', to: '2026-12-04', groupBy: 'day' });
      queryClient.setQueryData(adminKeys.orders(), { pages: [], pageParams: [] });
      queryClient.setQueryData(adminKeys.order('00000001-0000-4000-8000-000000000001'), null);
      queryClient.setQueryData(usageKey, { totals: { calls: 1 } });
      endTestSession(reason);
      expect(queryClient.getQueryData(adminKeys.orders())).toBeUndefined();
      expect(queryClient.getQueryData(usageKey)).toBeUndefined();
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
  it.each<EndReason>(['signedOut', 'unauthorized', 'expired'])(
    'should_forget_the_seen_notifications_when_the_session_ends_with_%s',
    (reason) => {
      startTestSession();
      const owner = testCustomerProfile.userId;
      markFeedSeen(owner, [{ id: 'n-1', createdAt: '2026-12-02T10:00:00.000Z' }]);
      markOpened(owner, 'n-2');
      endTestSession(reason);
      expect(getSeenMarker(owner).watermark).toBeNull();
      expect(getSeenMarker(owner).openedIds.size).toBe(0);
    },
  );

  it('should_forget_the_seen_notifications_when_a_session_starts', () => {
    const owner = testCustomerProfile.userId;
    markFeedSeen(owner, [{ id: 'n-1', createdAt: '2026-12-02T10:00:00.000Z' }]);
    startTestSession();
    expect(getSeenMarker(owner).watermark).toBeNull();
  });

  it('should_show_nothing_seen_by_one_person_to_the_next', () => {
    startTestSession();
    markOpened(testCustomerProfile.userId, 'n-1');
    endTestSession('signedOut');
    startTestSession(testAdminProfile);
    expect(getSeenMarker(testAdminProfile.userId).openedIds.size).toBe(0);
    expect(getSeenMarker(testCustomerProfile.userId).openedIds.size).toBe(0);
  });

  it.each<EndReason>(['signedOut', 'unauthorized', 'expired'])(
    'should_forget_the_open_assistant_conversation_when_the_session_ends_with_%s',
    (reason) => {
      startTestSession();
      useAssistantStore.getState().openConversation('conversation-fake-1');
      endTestSession(reason);
      expect(useAssistantStore.getState().conversationId).toBeNull();
    },
  );

  it('should_forget_the_open_assistant_conversation_when_a_session_starts', () => {
    useAssistantStore.getState().openConversation('conversation-fake-1');
    startTestSession();
    expect(useAssistantStore.getState().conversationId).toBeNull();
  });
});
