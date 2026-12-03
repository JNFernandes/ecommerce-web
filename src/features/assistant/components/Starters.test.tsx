import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { Starters } from './Starters';

const TEXTS = [
  'What is the status of my last order?',
  'Which products are in stock?',
  'Cancel my pending order',
];

describe('Starters', () => {
  it('should_show_three_44px_starters_with_the_exact_texts', async () => {
    const { container } = render(<Starters onPick={vi.fn()} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(TEXTS);
    for (const button of buttons) expect(button).toHaveClass('min-h-11', 'min-w-11');
    await expectNoA11yViolations(container);
  });

  it('should_pick_the_starter_text', async () => {
    const onPick = vi.fn();
    render(<Starters onPick={onPick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Which products are in stock?' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith('Which products are in stock?');
  });
});
