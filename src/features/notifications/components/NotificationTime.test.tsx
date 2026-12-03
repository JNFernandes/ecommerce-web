import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDateTime } from '@/shared/lib/time';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { NotificationTime } from './NotificationTime';

const NOW = Date.parse('2026-12-02T12:00:00.000Z');
const FIVE_MINUTES_AGO = '2026-12-02T11:55:00.000Z';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('NotificationTime', () => {
  it('should_show_the_relative_time_with_the_exact_time_for_hover_and_screen_readers', async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    const { container } = render(<NotificationTime iso={FIVE_MINUTES_AGO} />);
    const time = container.querySelector('time');
    expect(time).toHaveAttribute('datetime', FIVE_MINUTES_AGO);
    expect(time).toHaveAttribute('title', formatDateTime(FIVE_MINUTES_AGO));
    expect(time).toHaveTextContent(`5 minutes ago, ${formatDateTime(FIVE_MINUTES_AGO)}`);
    expect(screen.getByText(`, ${formatDateTime(FIVE_MINUTES_AGO)}`)).toHaveClass('sr-only');
    await expectNoA11yViolations(container);
  });

  it('should_say_just_now_for_a_time_in_the_future', () => {
    render(<NotificationTime iso="2026-12-02T12:10:00.000Z" />);
    expect(screen.getByText('just now', { exact: false })).toBeInTheDocument();
  });

  it('should_show_a_dash_without_a_title_for_an_invalid_time', () => {
    const { container } = render(<NotificationTime iso="not-a-date" />);
    const time = container.querySelector('time');
    expect(time).toHaveTextContent('—');
    expect(time).not.toHaveAttribute('title');
    expect(time).not.toHaveAttribute('datetime');
  });

  it('should_update_the_text_as_time_passes', () => {
    render(<NotificationTime iso={FIVE_MINUTES_AGO} />);
    expect(screen.getByText('5 minutes ago', { exact: false })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText('6 minutes ago', { exact: false })).toBeInTheDocument();
  });
});
