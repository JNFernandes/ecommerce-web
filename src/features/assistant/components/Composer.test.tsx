import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import type { SendResult } from '../hooks/useAssistantChat';
import { Composer, type ComposerProps } from './Composer';

function renderComposer(props: Partial<ComposerProps> = {}) {
  const onSend = vi.fn<(text: string) => Promise<SendResult>>(() => Promise.resolve('sent'));
  const onStop = vi.fn();
  const composerRef = createRef<HTMLTextAreaElement>();
  const view = render(
    <Composer
      composerRef={composerRef}
      streaming={false}
      onSend={onSend}
      onStop={onStop}
      {...props}
    />,
  );
  return { ...view, onSend: props.onSend ?? onSend, onStop, composerRef };
}

const field = () => screen.getByRole('textbox', { name: 'Message the assistant' });

describe('Composer', () => {
  it('should_send_on_enter_and_clear_the_field_once_sent', async () => {
    const { onSend, composerRef, container } = renderComposer();
    expect(composerRef.current).toBe(field());
    await userEvent.type(field(), 'Where is my order?{Enter}');
    expect(onSend).toHaveBeenCalledExactlyOnceWith('Where is my order?');
    expect(field()).toHaveValue('');
    expect(
      screen.getByText(
        'The assistant can make mistakes. Check order details on the Orders page before you rely on them.',
      ),
    ).toBeVisible();
    await expectNoA11yViolations(container);
  });

  it('should_add_a_new_line_on_shift_enter', async () => {
    const { onSend } = renderComposer();
    await userEvent.type(field(), 'one{Shift>}{Enter}{/Shift}two');
    expect(field()).toHaveValue('one\ntwo');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('should_not_send_on_enter_during_ime_composition', () => {
    const { onSend } = renderComposer();
    fireEvent.change(field(), { target: { value: 'にほん' } });
    fireEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    expect(onSend).not.toHaveBeenCalled();
  });

  it('should_do_nothing_for_whitespace_only', async () => {
    const { onSend } = renderComposer();
    await userEvent.type(field(), '   {Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(onSend).not.toHaveBeenCalled();
  });

  it('should_show_the_counter_and_block_send_over_2000_characters', async () => {
    const { onSend, container } = renderComposer();
    fireEvent.change(field(), { target: { value: 'a'.repeat(2001) } });
    const counter = screen.getByText('2001 / 2000 characters. Shorten your message to send it.');
    expect(counter).toHaveClass('text-brick-text');
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    expect(field()).toHaveAccessibleDescription(/2001 \/ 2000 characters/);
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    await expectNoA11yViolations(container);
  });

  it.each<SendResult>(['blocked', 'refused'])('should_keep_the_text_when_%s', async (result) => {
    const onSend = vi.fn(() => Promise.resolve(result));
    renderComposer({ onSend });
    await userEvent.type(field(), 'yes{Enter}');
    expect(onSend).toHaveBeenCalledOnce();
    expect(field()).toHaveValue('yes');
  });

  it('should_be_read_only_only_while_a_send_is_in_flight', async () => {
    let finish: (value: SendResult) => void = () => undefined;
    const onSend = vi.fn(
      () =>
        new Promise<SendResult>((resolve) => {
          finish = resolve;
        }),
    );
    renderComposer({ onSend });
    await userEvent.type(field(), 'Hello{Enter}');
    expect(field()).toHaveAttribute('readonly');
    expect(field()).toHaveFocus();
    await act(async () => {
      finish('sent');
      await Promise.resolve();
    });
    expect(field()).not.toHaveAttribute('readonly');
  });

  it('should_show_stop_while_streaming_reachable_by_tab', async () => {
    const { onStop, container } = renderComposer({ streaming: true });
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    field().focus();
    await userEvent.tab();
    const stop = screen.getByRole('button', { name: 'Stop' });
    expect(stop).toHaveFocus();
    expect(stop).toHaveClass('min-h-11', 'min-w-11');
    await userEvent.keyboard('{Enter}');
    expect(onStop).toHaveBeenCalledOnce();
    await expectNoA11yViolations(container);
  });

  it('should_not_send_on_enter_while_streaming', async () => {
    const { onSend } = renderComposer({ streaming: true });
    await userEvent.type(field(), 'Next{Enter}');
    expect(onSend).not.toHaveBeenCalled();
    expect(field()).toHaveValue('Next');
  });

  it('should_point_to_the_card_while_an_approval_waits', async () => {
    const { container } = renderComposer({ note: 'useCard' });
    expect(screen.getAllByRole('status').map((n) => n.textContent)).toContain(
      'Use the buttons on the card to approve or keep the order.',
    );
    await expectNoA11yViolations(container);
  });

  it('should_start_with_the_text_it_is_given', () => {
    renderComposer({ initialText: 'Where is my order?' });
    expect(field()).toHaveValue('Where is my order?');
  });

  it('should_not_submit_when_enter_stops_the_answer_and_return_focus_to_the_field', async () => {
    const onSend = vi.fn(() => Promise.resolve<SendResult>('sent'));
    const onStop = vi.fn();
    const composerRef = createRef<HTMLTextAreaElement>();
    const { rerender } = render(
      <Composer composerRef={composerRef} streaming onSend={onSend} onStop={onStop} />,
    );
    fireEvent.change(field(), { target: { value: 'Keep me' } });
    const stop = screen.getByRole('button', { name: 'Stop' });
    stop.focus();
    await userEvent.keyboard('{Enter}');
    rerender(
      <Composer composerRef={composerRef} streaming={false} onSend={onSend} onStop={onStop} />,
    );
    expect(onStop).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Send' })).not.toBe(stop);
    expect(field()).toHaveFocus();
    expect(onSend).not.toHaveBeenCalled();
    expect(field()).toHaveValue('Keep me');
  });
});
