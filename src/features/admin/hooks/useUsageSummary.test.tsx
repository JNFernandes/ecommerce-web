import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSessionNavigator } from '@/shared/api/unauthorized';
import {
  usageByDay,
  usageByModelFixture,
  usageHandlers,
  usageQueryOf,
  USAGE_REQUEST_ID,
} from '@/shared/test/handlers/admin';
import type { RecordingHandler } from '@/shared/test/handlers/orders';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { adminKeys } from '../adminKeys';
import type { UsageQuery } from '../lib/usageRange';
import { useUsageSummary } from './useUsageSummary';

const WEEK: UsageQuery = { from: '2026-11-28', to: '2026-12-04', groupBy: 'day' };

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

function renderSummary(query: UsageQuery = WEEK) {
  const client = createTestQueryClient();
  const view = renderHook(({ current }: { current: UsageQuery }) => useUsageSummary(current), {
    initialProps: { current: query },
    wrapper: queryWrapper(client),
  });
  return { ...view, client };
}

let navigate: ReturnType<typeof vi.fn<(to: string) => Promise<void>>>;

beforeEach(() => {
  navigate = vi.fn<(to: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
  startTestSession(testAdminProfile);
});

afterEach(() => {
  resetSession();
});

describe('useUsageSummary', () => {
  it('should_send_exactly_the_range_and_grouping_and_cache_it_under_the_usage_key', async () => {
    const usage = use(usageHandlers.byDay(7));
    const { result, client } = renderSummary();
    expect(result.current.state).toBe('loading');
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    expect(usageQueryOf(usage.requests[0])).toStrictEqual({
      from: '2026-11-28',
      to: '2026-12-04',
      groupBy: 'day',
    });
    expect(result.current.summary).toEqual(usageByDay(7));
    expect(client.getQueryData(adminKeys.usage(WEEK))).toEqual(usageByDay(7));
    expect(result.current.announcement).toBe('');
  });

  it('should_be_empty_without_calls', async () => {
    use(usageHandlers.noUsage());
    const { result } = renderSummary();
    await waitFor(() => {
      expect(result.current.state).toBe('empty');
    });
    expect(result.current.summary?.totals.calls).toBe(0);
  });

  it('should_keep_the_previous_summary_while_a_new_query_loads', async () => {
    use(usageHandlers.byDay(7));
    const { result, rerender, client } = renderSummary();
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    use(usageHandlers.never());
    const byModel: UsageQuery = { ...WEEK, groupBy: 'model' };
    rerender({ current: byModel });
    expect(result.current.state).toBe('success');
    expect(result.current.isUpdating).toBe(true);
    expect(result.current.summary?.groupBy).toBe('day');
    await waitFor(() => {
      expect(client.getQueryState(adminKeys.usage(byModel))?.fetchStatus).toBe('fetching');
    });
    use(usageHandlers.byModel());
    const byKind: UsageQuery = { ...WEEK, groupBy: 'kind' };
    rerender({ current: byKind });
    await waitFor(() => {
      expect(client.getQueryState(adminKeys.usage(byModel))?.fetchStatus).toBe('idle');
    });
  });

  it('should_announce_the_new_result_once_it_has_loaded', async () => {
    use(usageHandlers.byGrouping());
    const { result, rerender } = renderSummary();
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    rerender({ current: { ...WEEK, groupBy: 'model' } });
    expect(result.current.announcement).toBe('');
    await waitFor(() => {
      expect(result.current.isUpdating).toBe(false);
    });
    expect(result.current.summary).toEqual(usageByModelFixture);
    expect(result.current.announcement).toBe('Usage for 7 days, grouped by model');
  });

  it('should_be_forbidden_without_a_summary', async () => {
    const usage = use(usageHandlers.forbidden());
    const { result } = renderSummary();
    await waitFor(() => {
      expect(result.current.state).toBe('forbidden');
    });
    expect(result.current.failure).toEqual({ kind: 'forbidden' });
    expect(result.current.summary).toBeNull();
    expect(usage.requests).toHaveLength(1);
  });

  it('should_not_show_earlier_data_after_a_forbidden_answer', async () => {
    use(usageHandlers.sequence({ body: usageByDay(7) }, { status: 403 }));
    const { result } = renderSummary();
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.state).toBe('forbidden');
    });
    expect(result.current.summary).toBeNull();
    expect(result.current.isUpdating).toBe(false);
  });

  it('should_map_a_refused_range_to_range_refused', async () => {
    use(usageHandlers.rangeRefused());
    const { result } = renderSummary();
    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });
    expect(result.current.failure).toEqual({ kind: 'rangeRefused' });
  });

  it('should_map_an_unavailable_service_with_its_reference', async () => {
    const usage = use(usageHandlers.unavailable());
    const { result } = renderSummary();
    await waitFor(
      () => {
        expect(result.current.state).toBe('error');
      },
      { timeout: 5_000 },
    );
    expect(result.current.failure).toEqual({ kind: 'unavailable', requestId: USAGE_REQUEST_ID });
    expect(usage.requests.length).toBeGreaterThan(1);
  });

  it('should_map_an_invalid_body_to_failed', async () => {
    use(usageHandlers.invalid());
    const { result } = renderSummary();
    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });
    expect(result.current.failure).toMatchObject({ kind: 'failed' });
  });

  it('should_leave_unauthorized_to_the_central_handler', async () => {
    use(usageHandlers.unauthorized());
    const { result } = renderSummary();
    await waitFor(() => {
      expect(navigate).toHaveBeenCalledTimes(1);
    });
    expect(result.current.state).toBe('loading');
    expect(result.current.failure).toBeNull();
  });

  it('should_read_again_on_retry', async () => {
    use(usageHandlers.sequence({ status: 500 }, { body: usageByDay(7) }));
    const { result } = renderSummary();
    await waitFor(() => {
      expect(result.current.state).toBe('error');
    });
    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.state).toBe('success');
    });
  });
});
