import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { NewConversationDialog } from './NewConversationDialog';

function Harness({ onConfirm }: { readonly onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
      >
        New conversation
      </button>
      <NewConversationDialog
        open={open}
        onConfirm={() => {
          setOpen(false);
          onConfirm();
        }}
        onCancel={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

describe('NewConversationDialog', () => {
  it('should_ask_with_the_title_body_and_both_choices', async () => {
    render(<Harness onConfirm={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    const dialog = screen.getByRole('dialog', { name: 'Start a new conversation?' });
    expect(dialog).toHaveAccessibleDescription('The answer being written will stop.');
    expect(screen.getByRole('button', { name: 'Start new conversation' })).toHaveClass('bg-brick');
    expect(screen.getByRole('button', { name: 'Keep this conversation' })).toBeVisible();
    await expectNoA11yViolations(document.body);
  });

  it('should_keep_on_escape_and_return_focus_to_new_conversation', async () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    const trigger = screen.getByRole('button', { name: 'New conversation' });
    await userEvent.click(trigger);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('should_confirm', async () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    await userEvent.click(screen.getByRole('button', { name: 'Start new conversation' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
