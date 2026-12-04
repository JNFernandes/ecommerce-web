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

  // The demo guide (src/features/demo/copy.ts) repeats two of these literals as copyable prompts.
  // Features never import each other, so both tests pin the words: a change here must change
  // the guide too (specs/008 research R9).
  it('should_keep_the_two_starters_the_demo_guide_repeats', () => {
    render(<Starters onPick={vi.fn()} />);
    expect(
      screen.getByRole('button', { name: 'What is the status of my last order?' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel my pending order' })).toBeInTheDocument();
  });

  it('should_pick_the_starter_text', async () => {
    const onPick = vi.fn();
    render(<Starters onPick={onPick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Which products are in stock?' }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith('Which products are in stock?');
  });
});
