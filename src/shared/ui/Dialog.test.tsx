import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { Button } from './Button';
import { Dialog } from './Dialog';

function Harness({ withActions = true }: { withActions?: boolean }) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        onClick={() => {
          setOpen(true);
        }}
      >
        Cancel order
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Cancel this order?"
        description="The order and its reservation are released. This can't be undone."
        footer={
          withActions ? (
            <>
              <Button variant="neutral" onClick={close}>
                Keep order
              </Button>
              <Button variant="danger" onClick={close}>
                Cancel order now
              </Button>
            </>
          ) : undefined
        }
      />
    </>
  );
}

describe('Dialog', () => {
  it('should_open_labelled_and_focus_the_first_control', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    const dialog = screen.getByRole('dialog', { name: 'Cancel this order?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription(/can't be undone/);
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
    await expectNoA11yViolations(document.body);
  });

  it('should_trap_focus_in_both_directions', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    const close = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('button', { name: 'Cancel order now' });
    await userEvent.tab({ shift: true });
    expect(last).toHaveFocus();
    await userEvent.tab();
    expect(close).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Keep order' })).toHaveFocus();
  });

  it('should_close_on_escape_and_return_focus_to_the_trigger', async () => {
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Cancel order' });
    await userEvent.click(trigger);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('should_close_from_the_close_button', async () => {
    render(<Harness withActions={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('should_ignore_other_keys', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel order' }));
    await userEvent.keyboard('a');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
