import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { formatAmount } from '@/shared/lib/money';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { approvalId, approvalRequest, assistantOrderId } from '@/shared/test/handlers/assistant';
import {
  closeApproval,
  failApproval,
  reopenApproval,
  checkApproval,
  sendApproval,
  waitingApproval,
  type ApprovalState,
} from '../lib/turn';
import { CancelOrderApproval } from './CancelOrderApproval';

const NOW = Date.parse('2026-12-03T10:02:00.000Z');

function renderCard(state: ApprovalState) {
  const onDecide = vi.fn();
  const onRetry = vi.fn();
  const onExpire = vi.fn();
  const view = render(
    <CancelOrderApproval
      state={state}
      onDecide={onDecide}
      onRetry={onRetry}
      onExpire={onExpire}
      now={NOW}
    />,
  );
  return { ...view, onDecide, onRetry, onExpire };
}

const waiting = waitingApproval(approvalRequest(), null);

describe('CancelOrderApproval', () => {
  it('should_show_the_order_status_and_total_without_a_currency', async () => {
    const { container } = renderCard(
      waitingApproval(approvalRequest({ totalAmount: 59.9, currency: 'EUR' }), null),
    );
    const card = screen.getByRole('region', { name: 'Cancel order' });
    expect(screen.getByText(assistantOrderId(1))).toHaveClass('break-all');
    expect(card).toHaveTextContent('StatusPending');
    expect(card).toHaveTextContent(`Total${formatAmount(59.9)}`);
    expect(card).not.toHaveTextContent('EUR');
    expect(card).not.toHaveTextContent('€');
    expect(screen.getByRole('button', { name: 'Approve cancellation' })).toHaveClass('bg-brick');
    expect(screen.getByRole('button', { name: 'Keep the order' })).toBeEnabled();
    await expectNoA11yViolations(container);
  });

  it('should_say_total_unknown_when_there_is_no_total', async () => {
    const { container } = renderCard(waitingApproval(approvalRequest({ totalAmount: null }), null));
    expect(screen.getByRole('region')).toHaveTextContent('TotalTotal unknown');
    await expectNoA11yViolations(container);
  });

  it('should_show_an_unknown_status_with_the_neutral_badge', () => {
    renderCard(waitingApproval(approvalRequest({ status: 'ON_HOLD' }), null));
    expect(screen.getByRole('region')).toHaveTextContent('StatusUnknown');
  });

  it('should_pass_the_decisions_through_with_the_approval_id', async () => {
    const { onDecide } = renderCard(waiting);
    await userEvent.click(screen.getByRole('button', { name: 'Approve cancellation' }));
    expect(onDecide).toHaveBeenCalledExactlyOnceWith(approvalId(1), 'approve');
  });

  it('should_decline_with_reject', async () => {
    const { onDecide } = renderCard(waiting);
    await userEvent.click(screen.getByRole('button', { name: 'Keep the order' }));
    expect(onDecide).toHaveBeenCalledExactlyOnceWith(approvalId(1), 'reject');
  });

  it('should_offer_only_dont_approve_for_an_unknown_action', async () => {
    const { container, onDecide } = renderCard(
      waitingApproval(approvalRequest({ action: 'refund_order' }), null),
    );
    expect(screen.getByRole('region', { name: 'Proposed action' })).toHaveTextContent(
      "The assistant proposed an action this page can't show.",
    );
    expect(screen.queryByRole('button', { name: 'Approve cancellation' })).toBeNull();
    expect(screen.queryByText(assistantOrderId(1))).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: "Don't approve" }));
    expect(onDecide).toHaveBeenCalledExactlyOnceWith(approvalId(1), 'reject');
    await expectNoA11yViolations(container);
  });

  it('should_call_expire_with_the_approval_id', () => {
    const { onExpire } = renderCard(
      waitingApproval(approvalRequest({ expiresAt: '2026-12-03T10:00:00.000Z' }), null),
    );
    expect(onExpire).toHaveBeenCalledExactlyOnceWith(approvalId(1));
  });

  it('should_show_the_failure_copy_reference_and_retry', async () => {
    const failed = failApproval(
      sendApproval(waiting, 'approve'),
      { kind: 'unavailable', reference: 'req-fake-9' },
      'decide',
    );
    const { container, onRetry } = renderCard(failed);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(
      'The assistant is not available right now. Orders, products and notifications still work.',
    );
    expect(alert).toHaveTextContent('Reference req-fake-9');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledExactlyOnceWith(approvalId(1));
    await expectNoA11yViolations(container);
  });

  it('should_show_the_note_after_a_decision_that_did_not_land', () => {
    renderCard(
      reopenApproval(
        checkApproval(sendApproval(waiting, 'approve')),
        "We couldn't send your decision. Try again.",
      ),
    );
    expect(screen.getByText("We couldn't send your decision. Try again.")).toBeVisible();
    expect(screen.getByRole('button', { name: 'Approve cancellation' })).toBeEnabled();
  });

  it.each([
    ['sending', sendApproval(waiting, 'approve')],
    ['checking', checkApproval(sendApproval(waiting, 'approve'))],
    ['closed', closeApproval(waiting, { tone: 'done', text: 'Order cancelled.' })],
  ])('should_pass_the_%s_phase_through', async (_phase, state) => {
    const { container } = renderCard(state);
    expect(screen.getByRole('button', { name: 'Keep the order' })).toBeDisabled();
    await expectNoA11yViolations(container);
  });
});
