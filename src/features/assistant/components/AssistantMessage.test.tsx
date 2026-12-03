import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { approvalId, approvalRequest } from '@/shared/test/handlers/assistant';
import { startAssistantTurn, waitingApproval, type AssistantTurn } from '../lib/turn';
import { AssistantMessage, type AssistantMessageProps } from './AssistantMessage';

function turnWith(overrides: Partial<AssistantTurn> = {}): AssistantTurn {
  return { ...startAssistantTurn('assistant-1', 'message'), ...overrides };
}

function renderMessage(props: AssistantMessageProps) {
  return render(
    <ol>
      <AssistantMessage {...props} />
    </ol>,
  );
}

const FINISHED = turnWith({
  status: 'finished',
  finishReason: 'completed',
  text: 'Your last order is **pending**.',
  chips: [{ callId: 'toolu_fake_01', label: 'orders' }],
});

describe('AssistantMessage', () => {
  it('should_show_the_label_chips_and_text_of_a_finished_answer', async () => {
    const { container } = renderMessage({ turn: FINISHED });
    expect(container.querySelector('li')).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByText('Assistant')).toBeVisible();
    const chips = screen.getByRole('list', { name: 'What the assistant did' });
    expect(chips).toHaveTextContent('Looked up your orders');
    expect(container.querySelector('strong')).toHaveTextContent('pending');
    expect(screen.queryByText('Stopped')).toBeNull();
    expect(screen.queryByText('Incomplete')).toBeNull();
    await expectNoA11yViolations(container);
  });

  it('should_be_busy_and_show_the_typing_indicator_while_streaming', async () => {
    const { container } = renderMessage({ turn: turnWith(), typing: true });
    expect(container.querySelector('li')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Assistant is writing…')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'What the assistant did' })).toBeNull();
    await expectNoA11yViolations(container);
  });

  it('should_mark_a_stopped_answer_with_icon_and_word', async () => {
    const { container } = renderMessage({ turn: turnWith({ status: 'stopped', text: 'Partial' }) });
    const marker = screen.getByText('Stopped');
    expect(marker.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Partial')).toBeVisible();
    await expectNoA11yViolations(container);
  });

  it('should_mark_an_incomplete_answer_with_icon_and_word', async () => {
    const { container } = renderMessage({
      turn: turnWith({ status: 'incomplete', text: 'Partial' }),
    });
    expect(screen.getByText('Incomplete').querySelector('svg')).not.toBeNull();
    await expectNoA11yViolations(container);
  });

  it.each(['tool_limit', 'tool_loop', 'blocked'])(
    'should_show_a_%s_answer_like_any_finished_answer',
    (finishReason) => {
      renderMessage({ turn: { ...FINISHED, finishReason } });
      expect(screen.queryByText('Stopped')).toBeNull();
      expect(screen.queryByText('Incomplete')).toBeNull();
      expect(screen.getByText(/Your last order is/)).toBeVisible();
    },
  );
});

describe('AssistantMessage (approval, failure, replacement)', () => {
  const handlers = () => ({ onDecide: vi.fn(), onRetryDecision: vi.fn(), onExpire: vi.fn() });

  it('should_show_the_card_below_the_text_and_wire_its_buttons', async () => {
    const approvalHandlers = handlers();
    const request = approvalRequest({
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
    const { container } = renderMessage({
      turn: { ...FINISHED, approval: request },
      card: waitingApproval(request, null),
      approvalHandlers,
    });
    const card = screen.getByRole('region', { name: 'Cancel order' });
    const text = screen.getByText(/Your last order is/);
    expect(text.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Keep the order' }));
    expect(approvalHandlers.onDecide).toHaveBeenCalledExactlyOnceWith(approvalId(1), 'reject');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_failure_with_the_incomplete_marker_and_its_next_step', async () => {
    const onTryAgain = vi.fn();
    const { container } = renderMessage({
      turn: turnWith({
        status: 'failed',
        text: 'Partial',
        failure: { kind: 'unavailable', reference: 'req-fake-1' },
      }),
      onTryAgain,
    });
    expect(screen.getByText('Incomplete')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The assistant is not available right now.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onTryAgain).toHaveBeenCalledOnce();
    await expectNoA11yViolations(container);
  });

  it('should_not_offer_a_next_step_on_an_older_turn', () => {
    renderMessage({
      turn: turnWith({ status: 'incomplete', failure: { kind: 'connectionLost' } }),
    });
    expect(screen.getByText('Connection lost.')).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('should_show_the_replacement_note_with_an_icon', async () => {
    const { container } = renderMessage({
      turn: { ...FINISHED, text: 'Fake replacement.', replaced: true, finishReason: 'replaced' },
    });
    const note = screen.getByText('This answer was replaced because it could not be verified.');
    expect(note.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    await expectNoA11yViolations(container);
  });
});
