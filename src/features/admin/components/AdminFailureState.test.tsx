import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { expectNoA11yViolations } from '@/shared/test/axe';
import type { AdminFailure } from '../lib/failure';
import { AdminFailureState } from './AdminFailureState';

function renderFailure(failure: AdminFailure, onRetry = vi.fn()) {
  return { ...render(<AdminFailureState failure={failure} onRetry={onRetry} />), onRetry };
}

describe('AdminFailureState', () => {
  it.each([
    ['unavailable', 'The admin data is unavailable right now. Try again shortly.'],
    ['offline', "We couldn't reach the shop. Check your connection and try again."],
    ['failed', 'Something went wrong loading this page. Try again.'],
    ['rangeRefused', "This date range can't be shown. Choose a range of 90 days or less."],
  ] as const)('should_explain_the_%s_failure_in_plain_words', async (kind, body) => {
    const { container } = renderFailure({ kind });
    expect(
      screen.getByRole('heading', { level: 2, name: "We couldn't load this page" }),
    ).toBeInTheDocument();
    expect(screen.getByText(body)).toBeInTheDocument();
    expect(screen.queryByText(/Reference/)).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_call_retry', async () => {
    const user = userEvent.setup();
    const { onRetry } = renderFailure({ kind: 'failed' });
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('should_show_and_copy_the_reference', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    const { container } = renderFailure({ kind: 'unavailable', requestId: 'req-fake-usage-1' });
    expect(screen.getByText('Reference:', { exact: false })).toHaveTextContent(
      'Reference: req-fake-usage-1',
    );
    await user.click(screen.getByRole('button', { name: 'Copy reference' }));
    expect(writeText).toHaveBeenCalledExactlyOnceWith('req-fake-usage-1');
    await expectNoA11yViolations(container);
  });

  it('should_log_without_the_reference_when_copying_fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    renderFailure({ kind: 'failed', requestId: 'req-fake-usage-1' });
    await user.click(screen.getByRole('button', { name: 'Copy reference' }));
    await vi.waitFor(() => {
      expect(warn).toHaveBeenCalledWith('admin reference not copied', { kind: 'failed' });
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('req-fake-usage-1');
  });

  it('should_render_nothing_for_forbidden', () => {
    const { container } = renderFailure({ kind: 'forbidden' });
    expect(container).toBeEmptyDOMElement();
  });

  it('should_use_a_level_3_heading_inside_a_card', () => {
    render(<AdminFailureState failure={{ kind: 'failed' }} onRetry={vi.fn()} headingLevel={3} />);
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
  });

  it('should_never_show_a_status_or_code', () => {
    const { container } = renderFailure({ kind: 'unavailable', requestId: 'req-1' });
    expect(container.textContent).not.toMatch(/\b(401|403|422|500|503)\b|HTTP_|FORBIDDEN/);
  });
});
