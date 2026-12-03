import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import type { AssistantFailure } from '../lib/failure';
import { AssistantFailureAlert } from './AssistantFailureAlert';

afterEach(() => {
  vi.restoreAllMocks();
});

function renderAlert(failure: AssistantFailure) {
  const onTryAgain = vi.fn();
  const onNewConversation = vi.fn();
  const view = render(
    <AssistantFailureAlert
      failure={failure}
      onTryAgain={onTryAgain}
      onNewConversation={onNewConversation}
    />,
  );
  return { ...view, onTryAgain, onNewConversation };
}

const STILL_WORK = 'Orders, products and notifications still work.';

describe('AssistantFailureAlert', () => {
  it.each<[AssistantFailure, string, 'alert' | 'status', string | null]>([
    [
      { kind: 'rateLimited', retryAfterSeconds: 45 },
      "You've sent a lot of messages. You can try again in 45 seconds.",
      'status',
      null,
    ],
    [
      { kind: 'rateLimited' },
      "You've sent a lot of messages. You can try again in a little while.",
      'status',
      null,
    ],
    [{ kind: 'usageLimit' }, STILL_WORK, 'alert', null],
    [{ kind: 'unavailable' }, STILL_WORK, 'alert', 'Try again'],
    [{ kind: 'connectionLost' }, 'Connection lost.', 'status', 'Try again'],
    [
      { kind: 'busy' },
      'An answer is already in progress. Please wait for it to finish.',
      'status',
      'Try again',
    ],
    [{ kind: 'full' }, 'This conversation is full.', 'status', 'Start a new conversation'],
    [
      { kind: 'invalidMessage' },
      "That message couldn't be sent. Try a shorter message.",
      'status',
      null,
    ],
  ])('should_show_%o_in_plain_words', async (failure, text, role, button) => {
    const { container } = renderAlert(failure);
    expect(screen.getByRole(role)).toHaveTextContent(text);
    const buttons = screen.queryAllByRole('button').map((b) => b.textContent);
    expect(buttons).toEqual(button === null ? [] : [button]);
    expect(container).not.toHaveTextContent(/[A-Z]{3,}_[A-Z]+/);
    await expectNoA11yViolations(container);
  });

  it('should_run_the_next_steps', async () => {
    const unavailable = renderAlert({ kind: 'unavailable' });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(unavailable.onTryAgain).toHaveBeenCalledOnce();
    unavailable.unmount();
    const full = renderAlert({ kind: 'full' });
    await userEvent.click(screen.getByRole('button', { name: 'Start a new conversation' }));
    expect(full.onNewConversation).toHaveBeenCalledOnce();
  });

  it('should_show_and_copy_the_reference', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const { container } = renderAlert({ kind: 'unavailable', reference: 'req-fake-assistant-1' });
    expect(screen.getByRole('alert')).toHaveTextContent('Reference req-fake-assistant-1');
    await user.click(screen.getByRole('button', { name: 'Copy reference' }));
    expect(writeText).toHaveBeenCalledExactlyOnceWith('req-fake-assistant-1');
    await expectNoA11yViolations(container);
  });

  it.each(['sessionExpired', 'notFound', 'approvalPending'] as const)(
    'should_render_nothing_for_%s',
    (kind) => {
      const { container } = renderAlert({ kind });
      expect(container).toBeEmptyDOMElement();
    },
  );
});
