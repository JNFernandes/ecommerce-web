import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { ProductPlate } from './ProductPlate';
import { LoadingRegion, Skeleton } from './Skeleton';
import { StatusBadge } from './StatusBadge';
import { Toast, ToastRegion } from './Toast';

afterEach(() => {
  vi.useRealTimers();
});

describe('StatusBadge', () => {
  it.each([
    ['PENDING', 'Pending', 'bg-amber-tint'],
    ['CONFIRMED', 'Confirmed', 'bg-spruce-tint'],
    ['CANCELLED', 'Cancelled', 'bg-brick-tint'],
  ])('should_show_%s_as_colour_icon_and_word', (status, word, colour) => {
    const { container } = render(<StatusBadge status={status} />);
    const badge = screen.getByText(word);
    expect(badge.className).toContain(colour);
    expect(container.querySelector('svg, [aria-hidden="true"]')).not.toBeNull();
  });

  it('should_pulse_the_pending_dot_only_when_motion_is_allowed', () => {
    const { container } = render(<StatusBadge status="PENDING" />);
    const ping = container.querySelector('.motion-safe\\:animate-ping');
    expect(ping).not.toBeNull();
    expect(container.querySelector('.animate-ping')).toBeNull();
  });

  it('should_render_an_unknown_status_as_a_neutral_badge', () => {
    render(<StatusBadge status="SHIPPED_TO_MARS" />);
    expect(screen.getByText('Unknown').className).toContain('bg-bone');
    expect(screen.queryByText('SHIPPED_TO_MARS')).not.toBeInTheDocument();
  });

  it('should_not_treat_object_keys_as_statuses', () => {
    render(<StatusBadge status="constructor" />);
    expect(screen.getByText('Unknown')).toBeInTheDocument();
  });

  it('should_have_no_accessibility_violations', async () => {
    const { container } = render(
      <p>
        <StatusBadge status="PENDING" /> <StatusBadge status="CONFIRMED" />{' '}
        <StatusBadge status="CANCELLED" /> <StatusBadge status="X" />
      </p>,
    );
    await expectNoA11yViolations(container);
  });
});

describe('Skeleton and LoadingRegion', () => {
  it('should_show_nothing_before_the_delay_then_announce_loading', () => {
    vi.useFakeTimers();
    render(
      <LoadingRegion label="Loading your orders">
        <Skeleton className="h-5 w-40" />
      </LoadingRegion>,
    );
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Loading your orders');
  });

  it('should_show_immediately_without_a_delay', async () => {
    const { container } = render(
      <LoadingRegion label="Loading" delayMs={0}>
        <Skeleton />
      </LoadingRegion>,
    );
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')?.className).toContain(
      'motion-safe:animate-pulse',
    );
    await expectNoA11yViolations(container);
  });
});

describe('EmptyState', () => {
  it('should_say_what_the_screen_is_for_and_offer_the_next_action', async () => {
    const { container } = render(
      <EmptyState
        title="No orders yet"
        description="Orders you place show up here."
        action={<Button>Browse products</Button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'No orders yet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Browse products' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_support_a_level_three_heading_without_an_action', () => {
    render(<EmptyState title="Nothing here" description="d" headingLevel={3} />);
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('ErrorState', () => {
  it('should_offer_a_retry_and_show_the_request_id', async () => {
    const onRetry = vi.fn();
    const { container } = render(
      <ErrorState
        title="We couldn't load your orders"
        description="Check your connection and try again."
        onRetry={onRetry}
        requestId="req-fake-123"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByText('req-fake-123')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_omit_retry_and_reference_when_not_given', () => {
    render(<ErrorState title="Not found" description="d" headingLevel={3} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(/Reference/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
  });
});

describe('Toast', () => {
  it('should_dismiss_from_its_button', async () => {
    const onDismiss = vi.fn();
    const { container } = render(
      <ToastRegion
        toasts={[
          { id: 1, tone: 'success', title: 'Order placed', description: 'We emailed you.' },
          { id: 2, tone: 'danger', title: 'Could not save' },
          { id: 3, tone: 'neutral', title: 'Saved' },
        ]}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole('region', { name: 'Notifications' })).toHaveAttribute(
      'aria-live',
      'polite',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss: Order placed' }));
    expect(onDismiss).toHaveBeenCalledWith(1);
    await expectNoA11yViolations(container);
  });

  it('should_dismiss_itself_after_at_least_five_seconds', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(
      <ol>
        <Toast
          toast={{ id: 7, tone: 'neutral', title: 'Saved' }}
          onDismiss={onDismiss}
          durationMs={1000}
        />
      </ol>,
    );
    act(() => {
      vi.advanceTimersByTime(4_999);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledWith(7);
  });
});

describe('ProductPlate', () => {
  it('should_show_initials_and_stay_hidden_from_assistive_technology', async () => {
    const { container } = render(<ProductPlate name="Wireless Mouse" />);
    const plate = container.firstElementChild;
    expect(plate).toHaveTextContent('WM');
    expect(plate).toHaveAttribute('aria-hidden', 'true');
    await expectNoA11yViolations(container);
  });

  it('should_fall_back_to_a_dash_for_an_empty_name', () => {
    const { container } = render(<ProductPlate name="   " />);
    expect(container.firstElementChild).toHaveTextContent('—');
  });
});
