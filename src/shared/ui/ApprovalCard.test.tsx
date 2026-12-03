import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatTime } from '@/shared/lib/time';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { ApprovalCard, type ApprovalCardProps, type ApprovalOutcome } from './ApprovalCard';

const EXPIRES = '2026-11-25T10:12:00Z';
const NOW = Date.parse(EXPIRES) - 581_000; // 9:41 left

function renderCard(props: Partial<ApprovalCardProps> = {}) {
  const onApprove = vi.fn();
  const onDecline = vi.fn();
  const onExpire = vi.fn();
  const view = render(
    <ApprovalCard
      title="Cancel order"
      summary={[
        { label: 'Order', value: 'fake-order-1' },
        { label: 'Total', value: '59.90' },
      ]}
      expiresAt={EXPIRES}
      approveLabel="Approve cancellation"
      declineLabel="Keep the order"
      onApprove={onApprove}
      onDecline={onDecline}
      onExpire={onExpire}
      phase="waiting"
      now={NOW}
      {...props}
    />,
  );
  return { ...view, onApprove, onDecline, onExpire };
}

const approve = () => screen.getByRole('button', { name: 'Approve cancellation' });
const decline = () => screen.getByRole('button', { name: 'Keep the order' });

afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

describe('ApprovalCard', () => {
  it('should_show_the_action_its_details_and_time_left_as_assistant_proposed', async () => {
    const { container } = renderCard();
    const card = screen.getByRole('region', { name: 'Cancel order' });
    expect(card).toHaveTextContent('Proposed by the assistant');
    expect(card).toHaveTextContent('Total59.90');
    expect(approve()).toBeEnabled();
    expect(decline()).toBeEnabled();
    await expectNoA11yViolations(container);
  });

  it('should_hide_the_countdown_digits_and_give_the_expiry_time_to_assistive_technology', () => {
    const { container } = renderCard();
    const digits = screen.getByText('Time left 9:41');
    expect(digits).toHaveAttribute('aria-hidden', 'true');
    const sr = screen.getByText(/Expires at/);
    expect(sr).toHaveClass('sr-only');
    expect(sr).toHaveTextContent(`Expires at ${formatTime(EXPIRES)}`);
    expect(container.querySelector('time')).toHaveAttribute('datetime', EXPIRES);
  });

  it('should_call_the_handler_once_for_two_clicks_in_one_frame', () => {
    const { onApprove, onDecline } = renderCard();
    fireEvent.click(approve());
    fireEvent.click(approve());
    fireEvent.click(decline());
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onDecline).not.toHaveBeenCalled();
  });

  it('should_accept_a_decision_again_once_it_is_back_in_waiting', () => {
    const { onDecline, rerender, onApprove, onExpire } = renderCard();
    fireEvent.click(decline());
    const props = {
      title: 'Cancel order',
      summary: [],
      expiresAt: EXPIRES,
      approveLabel: 'Approve cancellation',
      declineLabel: 'Keep the order',
      onApprove,
      onDecline,
      onExpire,
      now: NOW,
    };
    rerender(<ApprovalCard {...props} phase="checking" />);
    rerender(<ApprovalCard {...props} phase="waiting" />);
    fireEvent.click(decline());
    expect(onDecline).toHaveBeenCalledTimes(2);
  });

  it.each(['sending', 'checking', 'failed', 'closed'] as const)(
    'should_disable_the_buttons_in_%s',
    (phase) => {
      renderCard({ phase });
      expect(approve()).toBeDisabled();
      expect(decline()).toBeDisabled();
    },
  );

  it('should_show_only_decline_when_approve_is_omitted', async () => {
    const { container } = renderCard({
      onApprove: undefined,
      title: 'Proposed action',
      description: "The assistant proposed an action this page can't show.",
      declineLabel: "Don't approve",
      summary: [],
    });
    expect(screen.queryByRole('button', { name: 'Approve cancellation' })).toBeNull();
    expect(screen.getByRole('button', { name: "Don't approve" })).toBeEnabled();
    expect(
      screen.getByText("The assistant proposed an action this page can't show."),
    ).toBeVisible();
    await expectNoA11yViolations(container);
  });

  it('should_announce_one_minute_left_once', () => {
    const { rerender, onApprove, onDecline, onExpire } = renderCard();
    const region = () =>
      screen.getAllByRole('status').find((node) => node.classList.contains('sr-only'));
    expect(region()).toHaveTextContent('');
    const props = {
      title: 'Cancel order',
      summary: [],
      expiresAt: EXPIRES,
      approveLabel: 'Approve cancellation',
      declineLabel: 'Keep the order',
      onApprove,
      onDecline,
      onExpire,
      phase: 'waiting' as const,
    };
    rerender(<ApprovalCard {...props} now={Date.parse(EXPIRES) - 60_000} />);
    expect(region()).toHaveTextContent('One minute left to decide.');
    rerender(<ApprovalCard {...props} now={Date.parse(EXPIRES) - 30_000} />);
    expect(region()).toHaveTextContent('One minute left to decide.');
    expect(screen.getByText('Time left 0:30')).toBeInTheDocument();
  });

  it('should_call_on_expire_exactly_once_at_zero', () => {
    const { rerender, onExpire, onApprove, onDecline } = renderCard();
    const props = {
      title: 'Cancel order',
      summary: [],
      expiresAt: EXPIRES,
      approveLabel: 'Approve cancellation',
      declineLabel: 'Keep the order',
      onApprove,
      onDecline,
      onExpire,
      phase: 'waiting' as const,
    };
    rerender(<ApprovalCard {...props} now={Date.parse(EXPIRES) - 1} />);
    expect(onExpire).not.toHaveBeenCalled();
    rerender(<ApprovalCard {...props} now={Date.parse(EXPIRES)} />);
    rerender(<ApprovalCard {...props} now={Date.parse(EXPIRES) + 5000} />);
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Approve cancellation' })).toBeDisabled();
  });

  it('should_close_as_expired_from_the_expiry_time_after_the_tab_returns', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(NOW);
    const { onExpire } = renderCard({ now: undefined });
    expect(screen.getByText('Time left 9:41')).toBeInTheDocument();
    act(() => {
      focusManager.setFocused(false);
    });
    vi.setSystemTime(Date.parse(EXPIRES) + 60_000);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onExpire).not.toHaveBeenCalled();
    act(() => {
      focusManager.setFocused(true);
    });
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it.each(['2026-11-25T10:00:00Z', 'not a date'])(
    'should_expire_on_first_render_when_the_expiry_is_%s',
    (expiresAt) => {
      const { onExpire } = renderCard({ expiresAt });
      expect(onExpire).toHaveBeenCalledTimes(1);
      expect(approve()).toBeDisabled();
    },
  );

  it('should_show_checking_what_happened', async () => {
    const { container } = renderCard({ phase: 'checking' });
    expect(screen.getByText('Checking what happened…')).toBeVisible();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_error_reference_and_retry_when_failed', async () => {
    const onRetry = vi.fn();
    const { container } = renderCard({
      phase: 'failed',
      error: { text: 'The assistant is not available right now.', reference: 'req-1', onRetry },
    });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The assistant is not available right now.');
    expect(alert).toHaveTextContent('Reference req-1');
    expect(alert).toHaveClass('bg-brick-tint');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
    await expectNoA11yViolations(container);
  });

  it.each<[ApprovalOutcome, string]>([
    [{ tone: 'done', text: 'Order cancelled.' }, 'bg-spruce-tint'],
    [{ tone: 'neutral', text: 'Not approved. Nothing was changed.' }, 'bg-bone'],
    [{ tone: 'warning', text: 'We could not confirm the cancellation.' }, 'bg-amber-tint'],
  ])('should_show_the_closed_outcome_%o', async (outcome, tint) => {
    const outcomeRef = createRef<HTMLParagraphElement>();
    const { container } = renderCard({ phase: 'closed', outcome, outcomeRef });
    const line = screen.getByText(outcome.text);
    expect(line).toBe(outcomeRef.current);
    expect(line).toHaveAttribute('tabindex', '-1');
    expect(line).toHaveClass(tint);
    expect(line).not.toHaveClass('bg-brick-tint');
    expect(line.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByText(/Time left/)).toBeNull();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_built_in_expired_outcome_when_closed_without_one', () => {
    renderCard({ phase: 'closed' });
    expect(screen.getByText('Not approved. Nothing was changed.')).toHaveClass('bg-bone');
  });

  it('should_stack_full_width_buttons_below_sm', () => {
    renderCard();
    for (const button of [approve(), decline()]) {
      expect(button).toHaveClass('w-full', 'sm:w-auto', 'min-h-11', 'min-w-11');
    }
  });
});
