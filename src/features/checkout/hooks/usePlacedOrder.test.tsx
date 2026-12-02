import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  orderQueryHandlers,
  ordersUrls,
  PLACED_ORDER_ID,
  type RecordingHandler,
} from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { startTestSession } from '@/shared/test/session';
import { usePlacedOrder } from './usePlacedOrder';

function renderPlaced(orderId = PLACED_ORDER_ID, state: unknown = null) {
  const client = createTestQueryClient();
  function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[{ pathname: `/orders/placed/${orderId}`, state }]}>
          {children}
        </MemoryRouter>
      </QueryClientProvider>
    );
  }
  return renderHook(() => usePlacedOrder(orderId), { wrapper: Wrapper });
}

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

/** Lets in-flight requests answer: a few real macrotask turns (`setTimeout` is not faked). */
async function settle(): Promise<void> {
  await act(async () => {
    for (let turn = 0; turn < 10; turn++) {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    }
  });
}

/** Moves the polling clock (`setInterval` and `Date`) forward, then lets requests answer. */
async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await settle();
}

/** Ten 3 s polls, one step at a time so each answer arrives before the next poll. */
async function tenFastPolls(): Promise<void> {
  for (let poll = 0; poll < 10; poll++) await advance(3_000);
}

beforeEach(() => {
  // Polling runs on `setInterval` and ages on `Date`; requests keep real `setTimeout`.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  startTestSession();
});

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

describe('usePlacedOrder', () => {
  it('should_be_not_found_without_a_request_for_a_non_uuid_id', async () => {
    const query = use(orderQueryHandlers.pending());
    const { result } = renderPlaced('not-an-order');
    await settle();
    expect(result.current.state).toBe('notFound');
    expect(query.requests).toHaveLength(0);
  });

  it('should_show_a_pending_order_and_poll_every_3_s_then_back_off', async () => {
    const query = use(orderQueryHandlers.pending());
    const { result } = renderPlaced();
    expect(result.current.state).toBe('loading');
    await settle();
    expect(result.current.state).toBe('order');
    expect(result.current.order).toMatchObject({ orderId: PLACED_ORDER_ID, status: 'PENDING' });
    expect(query.requests).toHaveLength(1);
    expect(query.requests[0]?.body).toMatchObject({ variables: { orderId: PLACED_ORDER_ID } });

    await tenFastPolls();
    expect(query.requests).toHaveLength(11);
    // The eleventh poll waits 6 s, the next one 12 s.
    await advance(3_000);
    expect(query.requests).toHaveLength(11);
    await advance(3_000);
    expect(query.requests).toHaveLength(12);
    await advance(11_000);
    expect(query.requests).toHaveLength(12);
    await advance(1_000);
    expect(query.requests).toHaveLength(13);
  });

  it('should_stop_polling_once_confirmed_and_announce_the_change_only', async () => {
    use(orderQueryHandlers.pending());
    const { result } = renderPlaced();
    await settle();
    expect(result.current.announcement).toBe('');
    const confirmed = use(orderQueryHandlers.confirmed());
    await advance(3_000);
    expect(result.current.order?.status).toBe('CONFIRMED');
    expect(result.current.announcement).toBe('Order status: Confirmed');
    await advance(60_000);
    expect(confirmed.requests).toHaveLength(1);
  });

  it('should_not_poll_a_cancelled_order', async () => {
    const query = use(orderQueryHandlers.cancelled());
    const { result } = renderPlaced();
    await settle();
    expect(result.current.order?.status).toBe('CANCELLED');
    await advance(30_000);
    expect(query.requests).toHaveLength(1);
  });

  it('should_restart_the_back_off_when_the_status_changes', async () => {
    const missing = use(orderQueryHandlers.notProjected());
    const { result } = renderPlaced();
    await settle();
    await tenFastPolls();
    expect(missing.requests).toHaveLength(11);
    const pending = use(orderQueryHandlers.pending());
    await advance(6_000);
    expect(pending.requests).toHaveLength(1);
    expect(result.current.state).toBe('order');
    await advance(3_000);
    expect(pending.requests).toHaveLength(2);
  });

  it('should_record_a_missing_order_and_give_up_after_60_s', async () => {
    const query = use(orderQueryHandlers.notProjected());
    const { result } = renderPlaced();
    await settle();
    expect(result.current.state).toBe('recording');
    await tenFastPolls();
    expect(result.current.state).toBe('recording');
    expect(query.requests).toHaveLength(11);
    // Then 6 s (36 s), 12 s (48 s) and 15 s (63 s): past the 60 s window.
    await advance(6_000);
    await advance(12_000);
    expect(result.current.state).toBe('recording');
    await advance(15_000);
    expect(query.requests).toHaveLength(14);
    expect(result.current.state).toBe('notFound');
    const sent = query.requests.length;
    await advance(60_000);
    expect(query.requests).toHaveLength(sent);
  });

  it('should_be_not_found_for_a_bad_user_input_answer', async () => {
    use(orderQueryHandlers.badUserInput());
    const { result } = renderPlaced();
    await settle();
    expect(result.current.state).toBe('notFound');
  });

  it('should_be_an_error_with_retry_for_a_server_error', async () => {
    server.use(
      http.post(ordersUrls.graphql, () =>
        HttpResponse.json(
          { message: 'Internal server error' },
          { status: 500, headers: { 'X-Request-Id': 'req-fake-2' } },
        ),
      ),
    );
    const { result } = renderPlaced();
    await settle();
    expect(result.current.state).toBe('error');
    expect(result.current.error?.requestId).toBe('req-fake-2');
    use(orderQueryHandlers.pending());
    act(() => {
      result.current.retry();
    });
    await settle();
    expect(result.current.state).toBe('order');
  });

  it('should_read_just_placed_and_the_currency_from_the_navigation_state', async () => {
    use(orderQueryHandlers.notProjected());
    const { result } = renderPlaced(PLACED_ORDER_ID, { justPlaced: true, currency: 'EUR' });
    await settle();
    expect(result.current).toMatchObject({
      state: 'recording',
      justPlaced: true,
      currency: 'EUR',
    });
  });

  it.each([null, { justPlaced: false }, { currency: 'EUR' }, 'placed'])(
    'should_ignore_an_unexpected_navigation_state_%#',
    async (state) => {
      use(orderQueryHandlers.pending());
      const { result } = renderPlaced(PLACED_ORDER_ID, state);
      await settle();
      expect(result.current).toMatchObject({ justPlaced: false, currency: null });
    },
  );

  it('should_pause_polling_while_the_tab_is_hidden', async () => {
    const query = use(orderQueryHandlers.pending());
    renderPlaced();
    await settle();
    act(() => {
      focusManager.setFocused(false);
    });
    await advance(15_000);
    expect(query.requests).toHaveLength(1);
    act(() => {
      focusManager.setFocused(true);
    });
    await advance(3_000);
    expect(query.requests.length).toBeGreaterThan(1);
  });
});
