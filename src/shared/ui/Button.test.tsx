import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { Button } from './Button';

describe('Button', () => {
  it('should_run_its_action_on_click_and_keyboard', async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Place order</Button>);
    const button = screen.getByRole('button', { name: 'Place order' });
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.click(button);
    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('should_not_run_when_disabled', async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Place order
      </Button>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Place order' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('should_render_every_variant_with_a_44px_minimum_target', () => {
    render(
      <>
        <Button>Primary</Button>
        <Button variant="outline">Outline</Button>
        <Button variant="neutral">Neutral</Button>
        <Button variant="danger">Cancel order</Button>
        <Button type="submit">Submit</Button>
      </>,
    );
    for (const button of screen.getAllByRole('button')) {
      expect(button.className).toContain('min-h-11');
      expect(button.className).toContain('min-w-11');
    }
    expect(screen.getByRole('button', { name: 'Cancel order' }).className).toContain('bg-brick');
    expect(screen.getByRole('button', { name: 'Submit' })).toHaveAttribute('type', 'submit');
  });

  it('should_have_no_accessibility_violations', async () => {
    const { container } = render(
      <>
        <Button>Primary</Button>
        <Button disabled>Disabled</Button>
      </>,
    );
    await expectNoA11yViolations(container);
  });
});
