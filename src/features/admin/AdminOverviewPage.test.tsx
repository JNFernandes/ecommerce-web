import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { adminOrdersHandlers, usageByDay, usageHandlers } from '@/shared/test/handlers/admin';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { AdminLayout } from './AdminLayout';
import { AdminOverviewPage } from './AdminOverviewPage';

function renderPage() {
  const router = createMemoryRouter(
    [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <AdminOverviewPage /> },
          { path: 'orders', element: <h1>All orders stub</h1> },
          { path: 'ai-usage', element: <h1>AI usage stub</h1> },
        ],
      },
    ],
    { initialEntries: ['/admin'] },
  );
  const view = render(
    <QueryClientProvider client={createTestQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router };
}

const card = (name: string) => screen.getByRole('region', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-04T10:00:00Z');
  startTestSession(testAdminProfile);
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
});

describe('AdminOverviewPage', () => {
  it('should_show_the_title_heading_sub_nav_and_three_cards', async () => {
    server.use(adminOrdersHandlers.allStatuses().handler);
    server.use(usageHandlers.summary(usageByDay(1, '2026-12-04')).handler);
    const { container } = renderPage();
    expect(document.title).toBe('Admin overview | Parcel');
    expect(screen.getByRole('heading', { level: 1, name: 'Admin' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    const nav = screen.getByRole('navigation', { name: 'Admin' });
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await within(card('Orders')).findByText('On the newest 3 orders · 3 orders in total'),
    ).toBeInTheDocument();
    expect(await within(card('Assistant')).findByText('US$ 0.275142')).toBeInTheDocument();
    expect(within(card('Guardrails')).getByText('Guardrail blocks')).toBeInTheDocument();
    const grid = card('Orders').parentElement;
    expect(grid).toHaveClass('grid-cols-1', 'md:grid-cols-3');
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_orders_card_when_the_usage_read_fails', async () => {
    server.use(adminOrdersHandlers.allStatuses().handler);
    server.use(usageHandlers.server().handler);
    const { container } = renderPage();
    expect(
      await within(card('Assistant')).findByText(
        'Something went wrong loading this page. Try again.',
      ),
    ).toBeInTheDocument();
    expect(
      within(card('Guardrails')).getByText('Something went wrong loading this page. Try again.'),
    ).toBeInTheDocument();
    expect(
      await within(card('Orders')).findByText('On the newest 3 orders · 3 orders in total'),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_usage_cards_when_the_orders_read_is_forbidden', async () => {
    server.use(adminOrdersHandlers.forbidden().handler);
    server.use(usageHandlers.byDay(1).handler);
    const { container } = renderPage();
    expect(
      await within(card('Orders')).findByRole('heading', {
        level: 2,
        name: 'You do not have access',
      }),
    ).toBeInTheDocument();
    expect(await within(card('Assistant')).findByText('US$ 0.275142')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_reach_the_full_pages_through_the_card_links', async () => {
    server.use(adminOrdersHandlers.allStatuses().handler);
    server.use(usageHandlers.byDay(1).handler);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    const { router } = renderPage();
    await user.click(await within(card('Orders')).findByRole('link', { name: 'View all orders' }));
    expect(router.state.location.pathname).toBe('/admin/orders');
    await user.click(screen.getByRole('link', { name: 'Overview' }));
    await user.click(
      await within(card('Guardrails')).findByRole('link', { name: 'View AI usage' }),
    );
    expect(router.state.location.pathname).toBe('/admin/ai-usage');
  });
});
