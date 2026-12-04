import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  usageByDay,
  usageHandlers,
  usageQueryOf,
  USAGE_REQUEST_ID,
} from '@/shared/test/handlers/admin';
import type { RecordingHandler } from '@/shared/test/handlers/orders';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { AdminLayout } from './AdminLayout';
import { AdminUsagePage } from './AdminUsagePage';
import { formatUtcDay } from './lib/usageFormat';

function renderPage(path = '/admin/ai-usage') {
  const router = createMemoryRouter(
    [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [{ path: 'ai-usage', element: <AdminUsagePage /> }],
      },
    ],
    { initialEntries: [path] },
  );
  const view = render(
    <QueryClientProvider client={createTestQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router };
}

function use(handler: RecordingHandler): RecordingHandler {
  server.use(handler.handler);
  return handler;
}

const panel = () => screen.getByRole('tabpanel');
const liveRegion = () => document.querySelector('[data-live="admin-usage"]');
const DEFAULT_QUERY = { from: '2026-11-28', to: '2026-12-04', groupBy: 'day' };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-04T10:00:00Z');
  startTestSession(testAdminProfile);
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
});

describe('AdminUsagePage', () => {
  it('should_have_the_title_a_focusable_heading_and_the_intro', async () => {
    use(usageHandlers.byDay(7));
    const { container } = renderPage();
    expect(document.title).toBe('AI usage | Parcel');
    expect(screen.getByRole('heading', { level: 1, name: 'AI usage' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(
      screen.getByText(
        'How much the assistant is used and what it costs. Costs are estimates in US dollars.',
      ),
    ).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Usage by day' });
    await expectNoA11yViolations(container);
  });

  it('should_request_the_last_7_utc_days_by_day_and_show_the_results', async () => {
    const usage = use(usageHandlers.byDay(7));
    renderPage();
    await screen.findByRole('table', { name: 'Usage by day' });
    expect(usage.requests).toHaveLength(1);
    expect(usageQueryOf(usage.requests[0])).toStrictEqual(DEFAULT_QUERY);
    expect(screen.getByLabelText('Start date')).toHaveValue('2026-11-28');
    expect(screen.getByLabelText('End date')).toHaveValue('2026-12-04');
    const tiles = within(panel()).getAllByRole('term');
    expect(tiles).toHaveLength(9);
    expect(tiles[0]?.nextElementSibling).toHaveTextContent(String(usageByDay(7).totals.calls));
    expect(screen.getByRole('figure', { name: 'Calls per day' })).toBeInTheDocument();
  });

  it('should_switch_the_grouping_in_the_address_and_the_results', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    const usage = use(usageHandlers.byGrouping());
    const { router, container } = renderPage();
    const tabs = screen.getByRole('tablist', { name: 'Group by' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Day', 'Model', 'Kind']);
    await screen.findByRole('table', { name: 'Usage by day' });
    await user.click(screen.getByRole('tab', { name: 'Model' }));
    expect(router.state.location.search).toBe('?groupBy=model');
    expect(await screen.findByRole('table', { name: 'Usage by model' })).toBeInTheDocument();
    expect(screen.getByRole('figure', { name: 'Calls per model' })).toBeInTheDocument();
    expect(usageQueryOf(usage.requests.at(-1))).toStrictEqual({
      ...DEFAULT_QUERY,
      groupBy: 'model',
    });
    await waitFor(() => {
      expect(liveRegion()).toHaveTextContent('Usage for 7 days, grouped by model');
    });
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole('tab', { name: 'Day' }));
    expect(router.state.location.search).toBe('');
    expect(await screen.findByRole('table', { name: 'Usage by day' })).toBeInTheDocument();
  });

  it('should_keep_the_previous_result_while_updating', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    use(usageHandlers.byDay(7));
    renderPage();
    await screen.findByRole('table', { name: 'Usage by day' });
    use(usageHandlers.never());
    await user.click(screen.getByRole('tab', { name: 'Kind' }));
    expect(screen.getByText('Updating')).toBeInTheDocument();
    expect(panel()).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('table', { name: 'Usage by day' })).toBeInTheDocument();
  });

  it('should_show_the_skeleton_only_after_300_ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    use(usageHandlers.never());
    const { container } = renderPage();
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText('Loading usage')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(within(panel()).getByText('Loading usage')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Model' })).toBeEnabled();
    vi.useRealTimers();
    await expectNoA11yViolations(container);
  });

  it('should_show_no_usage_in_this_period_without_tiles_chart_or_table', async () => {
    use(usageHandlers.noUsage());
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No usage in this period' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `The assistant wasn't used between ${formatUtcDay('2026-11-28')} and ${formatUtcDay('2026-12-04')}.`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('figure')).not.toBeInTheDocument();
    expect(within(panel()).queryAllByRole('term')).toHaveLength(0);
    await expectNoA11yViolations(container);
  });

  it('should_show_the_failure_with_retry_and_reference', async () => {
    const usage = use(usageHandlers.sequence({ status: 500 }, { body: usageByDay(7) }));
    const { container } = renderPage();
    expect(
      await screen.findByText('Something went wrong loading this page. Try again.'),
    ).toBeInTheDocument();
    expect(screen.getByText(USAGE_REQUEST_ID)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\b500\b/);
    await expectNoA11yViolations(container);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table', { name: 'Usage by day' })).toBeInTheDocument();
    expect(usage.requests).toHaveLength(2);
  });

  it('should_show_you_do_not_have_access_when_the_service_answers_forbidden', async () => {
    use(usageHandlers.forbidden());
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('No access | Parcel');
    expect(screen.getByRole('navigation', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_not_show_earlier_data_after_a_forbidden_answer', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    use(usageHandlers.sequence({ body: usageByDay(7) }, { status: 403 }));
    renderPage();
    await screen.findByRole('table', { name: 'Usage by day' });
    await user.click(screen.getByRole('tab', { name: 'Model' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('term')).not.toBeInTheDocument();
  });

  it('should_request_only_the_defaults_for_an_invalid_range_in_the_address', async () => {
    const usage = use(usageHandlers.byDay(7));
    renderPage('/admin/ai-usage?from=2026-02-30&to=2026-12-04');
    await screen.findByRole('table', { name: 'Usage by day' });
    expect(usage.requests).toHaveLength(1);
    expect(usageQueryOf(usage.requests[0])).toStrictEqual(DEFAULT_QUERY);
  });

  describe('date range', () => {
    async function applyRange(
      user: ReturnType<typeof userEvent.setup>,
      from: string,
      to: string,
    ): Promise<void> {
      await user.clear(screen.getByLabelText('Start date'));
      await user.type(screen.getByLabelText('Start date'), from);
      await user.clear(screen.getByLabelText('End date'));
      await user.type(screen.getByLabelText('End date'), to);
      await user.click(screen.getByRole('button', { name: 'Apply' }));
    }

    it('should_reject_a_range_longer_than_90_days_without_a_request', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
      const usage = use(usageHandlers.byDay(7));
      const { router, container } = renderPage();
      await screen.findByRole('table', { name: 'Usage by day' });
      await applyRange(user, '2026-08-06', '2026-12-04');
      expect(screen.getByText('Choose a range of 90 days or less.')).toBeInTheDocument();
      expect(screen.getByLabelText('Start date')).toHaveFocus();
      expect(usage.requests).toHaveLength(1);
      expect(router.state.location.search).toBe('');
      expect(within(panel()).getAllByRole('term')).toHaveLength(9);
      await expectNoA11yViolations(container);
    });

    it('should_reject_a_reversed_range_without_a_request', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
      const usage = use(usageHandlers.byDay(7));
      const { router } = renderPage();
      await screen.findByRole('table', { name: 'Usage by day' });
      await applyRange(user, '2026-12-04', '2026-12-01');
      expect(
        screen.getByText('The start date must be on or before the end date.'),
      ).toBeInTheDocument();
      expect(usage.requests).toHaveLength(1);
      expect(router.state.location.search).toBe('');
      expect(screen.getByRole('table', { name: 'Usage by day' })).toBeInTheDocument();
    });

    it('should_apply_a_valid_range_to_the_address_and_the_request', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
      const usage = use(usageHandlers.byGrouping());
      const { router } = renderPage('/admin/ai-usage?groupBy=kind');
      await screen.findByRole('table', { name: 'Usage by kind' });
      await applyRange(user, '2026-11-01', '2026-11-30');
      expect(router.state.location.search).toBe('?groupBy=kind&from=2026-11-01&to=2026-11-30');
      await waitFor(() => {
        expect(usageQueryOf(usage.requests.at(-1))).toStrictEqual({
          from: '2026-11-01',
          to: '2026-11-30',
          groupBy: 'kind',
        });
      });
      await waitFor(() => {
        expect(liveRegion()).toHaveTextContent('Usage for 30 days, grouped by kind');
      });
    });

    it('should_show_a_plain_message_when_the_service_refuses_the_range', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
      use(usageHandlers.sequence({ body: usageByDay(7) }, { status: 422 }));
      const { container } = renderPage();
      await screen.findByRole('table', { name: 'Usage by day' });
      await applyRange(user, '2026-11-01', '2026-11-30');
      const message = "This date range can't be shown. Choose a range of 90 days or less.";
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(within(panel()).queryByText(message)).not.toBeInTheDocument();
      expect(within(panel()).queryByRole('heading')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      expect(container.textContent).not.toMatch(/422|Fake failure/);
      await expectNoA11yViolations(container);
    });

    it('should_reach_the_dates_apply_and_group_tabs_in_order_by_keyboard', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
      use(usageHandlers.byDay(7));
      renderPage();
      await screen.findByRole('table', { name: 'Usage by day' });
      screen.getByLabelText('Start date').focus();
      await user.tab();
      expect(screen.getByLabelText('End date')).toHaveFocus();
      await user.tab();
      expect(screen.getByRole('button', { name: 'Apply' })).toHaveFocus();
      await user.tab();
      expect(screen.getByRole('tab', { name: 'Day' })).toHaveFocus();
    });
  });
});
