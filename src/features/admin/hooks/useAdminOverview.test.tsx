import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import {
  adminOrdersAnswer,
  adminOrdersHandlers,
  adminRow,
  usageByDay,
  usageHandlers,
  usageQueryOf,
} from '@/shared/test/handlers/admin';
import { variablesOf, type RecordingHandler } from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { adminKeys } from '../adminKeys';
import { useAdminOverview } from './useAdminOverview';

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderOverview() {
  const client = createTestQueryClient();
  const view = renderHook(() => useAdminOverview(), { wrapper: queryWrapper(client) });
  return { ...view, client };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-04T10:00:00Z');
  setSessionNavigator(vi.fn(() => Promise.resolve()));
  startTestSession(testAdminProfile);
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
});

describe('useAdminOverview', () => {
  it('should_read_the_newest_orders_and_today_usage_once_each', async () => {
    const orders = use(
      adminOrdersHandlers.sequence(
        adminOrdersAnswer(
          [
            adminRow(1, { status: 'PENDING' }),
            adminRow(2, { status: 'CONFIRMED' }),
            adminRow(3, { status: 'CANCELLED' }),
            adminRow(4, { status: 'ON_HOLD' }),
          ],
          { totalCount: 132, hasNextPage: true },
        ),
      ),
    );
    const usage = use(usageHandlers.summary(usageByDay(1, '2026-12-04')));
    const { result, client } = renderOverview();
    expect(result.current.orders.state).toBe('loading');
    expect(result.current.usage.state).toBe('loading');
    await waitFor(() => {
      expect(result.current.orders.state).toBe('success');
      expect(result.current.usage.state).toBe('success');
    });
    expect(orders.requests).toHaveLength(1);
    expect(variablesOf(orders.requests[0])).toStrictEqual({ limit: 20, offset: 0 });
    expect(usage.requests).toHaveLength(1);
    expect(usageQueryOf(usage.requests[0])).toStrictEqual({
      from: '2026-12-04',
      to: '2026-12-04',
      groupBy: 'day',
    });
    expect(result.current.orders.counts).toEqual({
      pending: 1,
      confirmed: 1,
      cancelled: 1,
      other: 1,
      sampleSize: 4,
      totalCount: 132,
    });
    expect(result.current.usage.totals).toEqual(usageByDay(1, '2026-12-04').totals);
    expect(client.getQueryData(adminKeys.ordersOverview())).toBeDefined();
    expect(
      client.getQueryData(
        adminKeys.usage({ from: '2026-12-04', to: '2026-12-04', groupBy: 'day' }),
      ),
    ).toBeDefined();
  });

  it('should_be_empty_when_there_are_no_orders', async () => {
    use(adminOrdersHandlers.empty());
    use(usageHandlers.byDay(1));
    const { result } = renderOverview();
    await waitFor(() => {
      expect(result.current.orders.state).toBe('empty');
    });
    expect(result.current.orders.counts).toMatchObject({ sampleSize: 0, totalCount: 0 });
  });

  it('should_treat_zero_calls_today_as_a_value_not_empty', async () => {
    use(adminOrdersHandlers.allStatuses());
    use(usageHandlers.noUsage());
    const { result } = renderOverview();
    await waitFor(() => {
      expect(result.current.usage.state).toBe('success');
    });
    expect(result.current.usage.totals).toMatchObject({
      calls: 0,
      estimatedCostUsd: '0.000000',
    });
  });

  it('should_keep_the_orders_summary_when_the_usage_summary_fails', async () => {
    use(adminOrdersHandlers.allStatuses());
    const usage = use(usageHandlers.sequence({ status: 500 }, { body: usageByDay(1) }));
    const { result } = renderOverview();
    await waitFor(() => {
      expect(result.current.usage.state).toBe('error');
    });
    await waitFor(() => {
      expect(result.current.orders.state).toBe('success');
    });
    expect(result.current.usage.totals).toBeNull();
    expect(result.current.usage.failure).toMatchObject({ kind: 'failed' });
    expect(result.current.orders.counts).toMatchObject({ pending: 1, sampleSize: 3 });
    act(() => {
      result.current.usage.retry();
    });
    await waitFor(() => {
      expect(result.current.usage.state).toBe('success');
    });
    expect(usage.requests).toHaveLength(2);
  });

  it('should_keep_the_usage_summary_when_the_orders_summary_fails', async () => {
    use(adminOrdersHandlers.server());
    use(usageHandlers.byDay(1));
    const { result } = renderOverview();
    await waitFor(() => {
      expect(result.current.orders.state).toBe('error');
    });
    await waitFor(() => {
      expect(result.current.usage.state).toBe('success');
    });
    expect(result.current.orders.counts).toBeNull();
    expect(result.current.usage.totals).not.toBeNull();
  });

  it('should_be_forbidden_per_read_without_data', async () => {
    use(adminOrdersHandlers.forbidden());
    use(usageHandlers.forbidden());
    const { result } = renderOverview();
    await waitFor(() => {
      expect(result.current.orders.state).toBe('forbidden');
      expect(result.current.usage.state).toBe('forbidden');
    });
    expect(result.current.orders.counts).toBeNull();
    expect(result.current.usage.totals).toBeNull();
    expect(result.current.orders.failure).toEqual({ kind: 'forbidden' });
  });

  it('should_not_poll', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'Date'] });
    const orders = use(adminOrdersHandlers.allStatuses());
    const usage = use(usageHandlers.byDay(1));
    const { result } = renderOverview();
    await vi.waitFor(() => {
      expect(result.current.orders.state).toBe('success');
      expect(result.current.usage.state).toBe('success');
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(orders.requests).toHaveLength(1);
    expect(usage.requests).toHaveLength(1);
  });
});
