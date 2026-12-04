import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { CopyPromptButton } from './CopyPromptButton';

const PROMPT = 'Cancel my pending order';
const FAILED = "Couldn't copy. Select the prompt and copy it by hand.";

function withClipboard(writeText: ((text: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: writeText === undefined ? undefined : { writeText },
  });
}

function renderButton() {
  return render(
    <>
      <q id="prompt-1">{PROMPT}</q>
      <CopyPromptButton text={PROMPT} describedBy="prompt-1" />
    </>,
  );
}

afterEach(() => {
  withClipboard(undefined);
  vi.useRealTimers();
});

describe('CopyPromptButton', () => {
  it('should_copy_the_prompt_and_say_so_for_two_seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    // After setup: user-event installs its own clipboard stub.
    const writeText = vi.fn(() => Promise.resolve());
    withClipboard(writeText);
    const { container } = renderButton();
    const button = screen.getByRole('button', { name: 'Copy prompt' });
    expect(button).toHaveAttribute('aria-describedby', 'prompt-1');
    expect(screen.getByRole('status')).toHaveTextContent('');

    await user.click(button);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(PROMPT);
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(button.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Prompt copied.');
    await expectNoA11yViolations(container);

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(screen.getByRole('button', { name: 'Copy prompt' })).toBeInTheDocument();
  });

  it('should_explain_how_to_copy_by_hand_when_copying_fails', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const user = userEvent.setup();
    withClipboard(() => Promise.reject(new DOMException('denied', 'NotAllowedError')));
    const { container } = renderButton();
    await user.click(screen.getByRole('button', { name: 'Copy prompt' }));
    expect(screen.getByRole('status')).toHaveTextContent(FAILED);
    expect(screen.getByText(FAILED)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy prompt' })).toBeInTheDocument();
    expect(screen.getByText(PROMPT)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
