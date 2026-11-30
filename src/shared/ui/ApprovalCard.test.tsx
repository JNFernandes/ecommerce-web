import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { ApprovalCard, type ApprovalCardProps } from './ApprovalCard';

const NOW = Date.parse('2026-11-25T10:02:00Z');

function renderCard(props: Partial<ApprovalCardProps> = {}) {
  const onApprove = vi.fn();
  const onDecline = vi.fn();
  const view = render(
    <ApprovalCard
      title="Cancel order 3f2a9c1e"
      summary={[
        { label: 'Status', value: 'Pending' },
        { label: 'Total', value: '59.90' },
      ]}
      expiresAt="2026-11-25T10:12:00Z"
      approveLabel="Cancel order"
      declineLabel="Keep order"
      onApprove={onApprove}
      onDecline={onDecline}
      now={() => NOW}
      {...props}
    />,
  );
  return { ...view, onApprove, onDecline };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('ApprovalCard', () => {
  it('should_show_the_action_its_details_and_expiry_as_assistant_proposed', async () => {
    const { container } = renderCard();
    const card = screen.getByRole('region', { name: 'Cancel order 3f2a9c1e' });
    expect(card).toHaveTextContent('Proposed by the assistant');
    expect(card).toHaveTextContent('Total59.90');
    expect(container.querySelector('time')).toHaveAttribute('datetime', '2026-11-25T10:12:00Z');
    expect(card).toHaveTextContent(/Expires at/);
    await expectNoA11yViolations(container);
  });

  it('should_approve_once_and_then_disable_both_buttons', async () => {
    const { onApprove, onDecline } = renderCard();
    const approve = screen.getByRole('button', { name: 'Cancel order' });
    await userEvent.click(approve);
    await userEvent.click(approve);
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Keep order' })).toBeDisabled();
    expect(onDecline).not.toHaveBeenCalled();
  });

  it('should_decline_once', async () => {
    const { onApprove, onDecline } = renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Keep order' }));
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeDisabled();
    expect(onApprove).not.toHaveBeenCalled();
  });

  it('should_show_the_outcome_and_stay_closed', () => {
    renderCard({ outcome: { tone: 'done', text: 'Order cancelled.' } });
    expect(screen.getByRole('status')).toHaveTextContent('Order cancelled.');
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeDisabled();
  });

  it('should_show_a_failed_outcome', () => {
    renderCard({ outcome: { tone: 'failed', text: 'Cancellation could not be confirmed.' } });
    expect(screen.getByRole('status')).toHaveTextContent('could not be confirmed');
  });

  it('should_close_as_not_approved_when_already_expired', () => {
    renderCard({ now: () => Date.parse('2026-11-25T10:13:00Z') });
    expect(screen.getByRole('button', { name: 'Keep order' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Not approved: this request expired.');
    expect(screen.getByText(/Expired at/)).toBeInTheDocument();
  });

  it('should_close_when_the_expiry_passes_while_open', () => {
    vi.useFakeTimers();
    let now = NOW;
    renderCard({ now: () => now });
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeEnabled();
    act(() => {
      now += 10 * 60_000;
      vi.advanceTimersByTime(10 * 60_000);
    });
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Not approved');
  });
});
