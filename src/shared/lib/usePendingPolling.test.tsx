import { focusManager, useQuery, type QueryClient } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestQueryClient, queryWrapper } from '@/shared/test/render';
import { usePendingPolling } from './usePendingPolling';

const KEY = ['polling-test'] as const;

interface Props {
  readonly active: boolean;
  readonly watch: string;
}

/** A query polled by `usePendingPolling`; `fetches` counts the reads. */
function setup(initial: Props, fail = false) {
  const client: QueryClient = createTestQueryClient();
  const fetches = { count: 0 };
  const view = renderHook(
    ({ active, watch }: Props) => {
      const polling = usePendingPolling({ active, watch });
      const query = useQuery({
        queryKey: KEY,
        queryFn: () => {
          fetches.count += 1;
          return fail ? Promise.reject(new Error('fake failure')) : Promise.resolve(fetches.count);
        },
        staleTime: 0,
        refetchInterval: polling.refetchInterval,
        refetchIntervalInBackground: false,
        refetchOnWindowFocus: polling.refetchOnWindowFocus,
      });
      return { polling, query };
    },
    { initialProps: initial, wrapper: queryWrapper(client) },
  );
  return { ...view, client, fetches };
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Ten checks 3 s apart. */
async function tenFastChecks(): Promise<void> {
  for (let check = 0; check < 10; check++) await advance(3_000);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => {
    focusManager.setFocused(undefined);
  });
  vi.useRealTimers();
});

describe('usePendingPolling', () => {
  it('should_not_poll_while_inactive', async () => {
    const { result, client, fetches } = setup({ active: false, watch: 'CONFIRMED' });
    await advance(0);
    expect(fetches.count).toBe(1);
    const query = client.getQueryCache().find({ queryKey: KEY });
    if (!query) throw new Error('missing query');
    expect(result.current.polling.refetchInterval(query)).toBe(false);
    expect(result.current.polling.isPolling).toBe(false);
    await advance(60_000);
    expect(fetches.count).toBe(1);
  });

  it('should_check_every_3_s_ten_times_then_back_off_to_6_12_and_15_s', async () => {
    const { result, fetches } = setup({ active: true, watch: 'PENDING' });
    await advance(0);
    expect(fetches.count).toBe(1);
    expect(result.current.polling.isPolling).toBe(true);

    await tenFastChecks();
    expect(fetches.count).toBe(11);
    await advance(5_999);
    expect(fetches.count).toBe(11);
    await advance(1);
    expect(fetches.count).toBe(12);
    await advance(11_999);
    expect(fetches.count).toBe(12);
    await advance(1);
    expect(fetches.count).toBe(13);
    await advance(14_999);
    expect(fetches.count).toBe(13);
    await advance(1);
    expect(fetches.count).toBe(14);
    await advance(15_000);
    expect(fetches.count).toBe(15);
  });

  it('should_restart_at_3_s_when_the_watched_value_changes', async () => {
    const { rerender, fetches } = setup({ active: true, watch: 'PENDING:a' });
    await advance(0);
    await tenFastChecks();
    expect(fetches.count).toBe(11);
    rerender({ active: true, watch: 'PENDING:b' });
    await advance(3_000);
    expect(fetches.count).toBe(12);
    await advance(3_000);
    expect(fetches.count).toBe(13);
  });

  it('should_check_at_once_and_restart_at_3_s_when_the_tab_is_focused_again', async () => {
    const { fetches } = setup({ active: true, watch: 'PENDING' });
    await advance(0);
    await tenFastChecks();
    expect(fetches.count).toBe(11);
    act(() => {
      focusManager.setFocused(false);
    });
    act(() => {
      focusManager.setFocused(true);
    });
    await advance(0);
    expect(fetches.count).toBe(12);
    await advance(3_000);
    expect(fetches.count).toBe(13);
  });

  it('should_not_check_or_restart_on_a_focus_event_while_the_tab_stays_visible', async () => {
    const { fetches } = setup({ active: true, watch: 'PENDING' });
    await advance(0);
    await tenFastChecks();
    expect(fetches.count).toBe(11);
    // A visibility or focus event with the tab visible throughout (FR-062, US-08 polling.spec).
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(0);
    expect(fetches.count).toBe(11);
    // The back-off is not restarted: the next check is still 6 s after the last one.
    await advance(3_000);
    expect(fetches.count).toBe(11);
    await advance(3_000);
    expect(fetches.count).toBe(12);
  });

  it('should_check_on_focus_as_usual_when_not_polling', async () => {
    const { fetches } = setup({ active: false, watch: 'CONFIRMED' });
    await advance(0);
    expect(fetches.count).toBe(1);
    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    await advance(0);
    expect(fetches.count).toBe(2);
  });

  it('should_stop_while_the_query_is_in_error', async () => {
    const { result, client, fetches } = setup({ active: true, watch: 'PENDING' }, true);
    await advance(0);
    expect(fetches.count).toBe(1);
    const query = client.getQueryCache().find({ queryKey: KEY });
    if (!query) throw new Error('missing query');
    expect(query.state.status).toBe('error');
    expect(result.current.polling.refetchInterval(query)).toBe(false);
    await advance(60_000);
    expect(fetches.count).toBe(1);
  });

  it('should_not_be_polling_while_the_document_is_hidden', async () => {
    const { result, fetches } = setup({ active: true, watch: 'PENDING' });
    await advance(0);
    act(() => {
      focusManager.setFocused(false);
    });
    expect(result.current.polling.isPolling).toBe(false);
    await advance(60_000);
    expect(fetches.count).toBe(1);
    act(() => {
      focusManager.setFocused(true);
    });
    expect(result.current.polling.isPolling).toBe(true);
  });
});
