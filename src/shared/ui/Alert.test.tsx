import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { Alert } from './Alert';

describe('Alert', () => {
  it('should_announce_a_danger_alert_assertively_with_icon_title_and_text', async () => {
    const { container } = render(
      <Alert tone="danger" title="That didn't work">
        Check the details and try again.
      </Alert>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent("That didn't work");
    expect(alert).toHaveTextContent('Check the details and try again.');
    expect(alert.querySelector('svg')).not.toBeNull();
    await expectNoA11yViolations(container);
  });

  it('should_announce_an_info_alert_politely_with_icon_title_and_text', async () => {
    const { container } = render(
      <Alert tone="info" title="Your account is ready">
        Sign in to continue.
      </Alert>,
    );
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Your account is ready');
    expect(status).toHaveTextContent('Sign in to continue.');
    expect(status.querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_render_only_the_title_without_children', () => {
    render(<Alert tone="info" title="Just a title" />);
    expect(screen.getByRole('status')).toHaveTextContent('Just a title');
  });

  it('should_move_focus_to_the_alert_when_auto_focus_is_set', () => {
    render(<Alert tone="danger" title="Something went wrong" autoFocus />);
    expect(screen.getByRole('alert')).toHaveFocus();
  });

  it('should_leave_focus_alone_without_auto_focus', () => {
    render(<Alert tone="danger" title="Something went wrong" />);
    const alert = screen.getByRole('alert');
    expect(alert).not.toHaveFocus();
    expect(alert).not.toHaveAttribute('tabindex');
  });

  it('should_show_no_dismiss_button_without_on_dismiss', () => {
    render(<Alert tone="info" title="A notice" />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('should_call_on_dismiss_when_the_dismiss_button_is_clicked', async () => {
    const onDismiss = vi.fn();
    const { container } = render(<Alert tone="info" title="A notice" onDismiss={onDismiss} />);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    await expectNoA11yViolations(container);
  });

  it('should_call_on_dismiss_from_the_keyboard', async () => {
    const onDismiss = vi.fn();
    render(<Alert tone="info" title="A notice" onDismiss={onDismiss} />);
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard(' ');
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it('should_use_a_custom_dismiss_label', () => {
    render(
      <Alert tone="danger" title="A problem" onDismiss={vi.fn()} dismissLabel="Dismiss notice" />,
    );
    expect(screen.getByRole('button', { name: 'Dismiss notice' })).toHaveClass('size-11');
  });
});
