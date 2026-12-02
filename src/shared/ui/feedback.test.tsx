import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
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

  it('should_make_the_heading_a_focus_target_when_given_a_heading_ref', () => {
    const ref = createRef<HTMLHeadingElement>();
    render(<EmptyState title="Nothing here" description="d" headingRef={ref} />);
    const heading = screen.getByRole('heading', { level: 2, name: 'Nothing here' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    ref.current?.focus();
    expect(heading).toHaveFocus();
  });

  it('should_leave_the_heading_out_of_focus_order_by_default', () => {
    render(<EmptyState title="Nothing here" description="d" />);
    expect(screen.getByRole('heading', { level: 2 })).not.toHaveAttribute('tabindex');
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

  it('should_keep_the_default_duration_without_an_action', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(
      <ol>
        <Toast toast={{ id: 8, tone: 'neutral', title: 'Saved' }} onDismiss={onDismiss} />
      </ol>,
    );
    act(() => {
      vi.advanceTimersByTime(5_999);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledWith(8);
  });

  describe('with an action', () => {
    const undoToast = (onAction: () => void) => ({
      id: 9,
      tone: 'success' as const,
      title: 'Added to cart',
      description: '1 × Wireless Mouse',
      action: { label: 'Undo', onAction },
    });

    it('should_run_the_action_and_dismiss_when_pressed', async () => {
      const onAction = vi.fn();
      const onDismiss = vi.fn();
      const { container } = render(
        <ToastRegion toasts={[undoToast(onAction)]} onDismiss={onDismiss} />,
      );
      const undo = screen.getByRole('button', { name: 'Undo: Added to cart' });
      expect(undo).toHaveTextContent('Undo');
      await expectNoA11yViolations(container);
      await userEvent.click(undo);
      expect(onAction).toHaveBeenCalledTimes(1);
      expect(onDismiss).toHaveBeenCalledWith(9);
    });

    it('should_stay_for_8_seconds', () => {
      vi.useFakeTimers();
      const onDismiss = vi.fn();
      render(<ToastRegion toasts={[undoToast(vi.fn())]} onDismiss={onDismiss} />);
      act(() => {
        vi.advanceTimersByTime(7_999);
      });
      expect(onDismiss).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(onDismiss).toHaveBeenCalledWith(9);
    });

    it('should_pause_while_hovered', () => {
      vi.useFakeTimers();
      const onDismiss = vi.fn();
      render(<ToastRegion toasts={[undoToast(vi.fn())]} onDismiss={onDismiss} />);
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      fireEvent.mouseEnter(screen.getByRole('listitem'));
      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(onDismiss).not.toHaveBeenCalled();
      fireEvent.mouseLeave(screen.getByRole('listitem'));
      act(() => {
        vi.advanceTimersByTime(4_999);
      });
      expect(onDismiss).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(onDismiss).toHaveBeenCalledWith(9);
    });

    it('should_pause_while_focus_is_inside', () => {
      vi.useFakeTimers();
      const onDismiss = vi.fn();
      render(
        <>
          <ToastRegion toasts={[undoToast(vi.fn())]} onDismiss={onDismiss} />
          <button type="button">Elsewhere</button>
        </>,
      );
      act(() => {
        screen.getByRole('button', { name: 'Undo: Added to cart' }).focus();
      });
      act(() => {
        screen.getByRole('button', { name: 'Dismiss: Added to cart' }).focus();
      });
      act(() => {
        vi.advanceTimersByTime(20_000);
      });
      expect(onDismiss).not.toHaveBeenCalled();
      act(() => {
        screen.getByRole('button', { name: 'Elsewhere' }).focus();
      });
      act(() => {
        vi.advanceTimersByTime(8_000);
      });
      expect(onDismiss).toHaveBeenCalledWith(9);
    });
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

  it('should_dim_the_plate_when_dimmed', async () => {
    const { container, rerender } = render(<ProductPlate name="Webcam HD" />);
    expect(container.firstElementChild).toHaveClass('bg-spruce-tint', 'text-spruce');
    rerender(<ProductPlate name="Webcam HD" dimmed />);
    // A colour swap, not opacity, so the initials keep AA contrast.
    expect(container.firstElementChild).toHaveClass('bg-bone', 'text-ink-soft');
    expect(container.firstElementChild?.className).not.toMatch(/\bopacity-/);
    await expectNoA11yViolations(container);
  });
});
