import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime, formatTime } from '@/shared/lib/time';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { OrderRail, type RailStep } from './OrderRail';

const steps: RailStep[] = [
  { id: '1', at: '2026-11-25T10:00:00Z', title: 'Order placed', source: 'Orders', state: 'done' },
  {
    id: '2',
    at: '2026-11-25T10:00:02Z',
    title: 'Payment failed',
    source: 'Payments',
    state: 'failed',
  },
  {
    id: '3',
    at: '2026-11-25T10:00:03Z',
    title: 'Order cancelled',
    source: 'Orders',
    state: 'terminal',
  },
  { id: '4', at: null, title: 'Stock reserved', source: 'Inventory', state: 'pending' },
];

describe('OrderRail', () => {
  it('should_list_steps_in_order_with_time_title_source_and_state_word', async () => {
    const { container } = render(<OrderRail label="Order progress" steps={steps} />);
    const list = screen.getByRole('list', { name: 'Order progress' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent('Order placed, Done');
    expect(items[1]).toHaveTextContent('Payment failed, Failed');
    expect(items[2]).toHaveTextContent('Order cancelled, Final');
    expect(items[3]).toHaveTextContent('Stock reserved, Waiting');
    expect(items[3]).toHaveTextContent('Inventory');
    expect(container.querySelector('time')).toHaveAttribute('datetime', '2026-11-25T10:00:00Z');
    await expectNoA11yViolations(container);
  });

  it('should_pulse_the_pending_marker_only_when_motion_is_allowed', () => {
    const { container } = render(<OrderRail label="Progress" steps={[steps[3] as RailStep]} />);
    expect(container.querySelector('.motion-safe\\:animate-ping')).not.toBeNull();
  });
});

describe('OrderRail dates', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const at = (iso: string | null): RailStep => ({
    id: 'step',
    at: iso,
    title: 'Order placed',
    source: 'Orders',
    state: 'done',
  });

  it('should_show_only_the_time_for_a_step_dated_today', async () => {
    const iso = '2026-12-02T11:30:00.000Z';
    const { container } = render(<OrderRail label="Order timeline" steps={[at(iso)]} />);
    const time = container.querySelector('time');
    expect(time).toHaveTextContent(formatTime(iso));
    expect(time).toHaveAttribute('datetime', iso);
    await expectNoA11yViolations(container);
  });

  it('should_show_the_date_and_time_for_a_step_on_another_day', () => {
    const iso = '2026-11-25T10:00:00.000Z';
    const { container } = render(<OrderRail label="Order timeline" steps={[at(iso)]} />);
    expect(container.querySelector('time')).toHaveTextContent(formatDateTime(iso));
  });

  it('should_show_a_dash_for_a_step_without_a_time', () => {
    render(<OrderRail label="Order timeline" steps={[at(null)]} />);
    expect(screen.getByRole('listitem')).toHaveTextContent(/^—/);
  });
});
