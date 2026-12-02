import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StockState } from '@/shared/lib/stock';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { StockBadge } from './StockBadge';

const STATES: readonly [StockState, string][] = [
  [{ kind: 'inStock' }, 'In stock'],
  [{ kind: 'low', count: 3 }, 'Only 3 left'],
  [{ kind: 'soldOut' }, 'Sold out'],
  [{ kind: 'unknown' }, 'Availability unknown'],
  [{ kind: 'gone' }, 'No longer available'],
];

describe('StockBadge', () => {
  it.each(STATES)('should_show_%j_as_a_word_and_a_hidden_icon', (state, word) => {
    const { container } = render(<StockBadge state={state} />);
    expect(screen.getByText(word)).toBeInTheDocument();
    const icon = container.querySelector('svg');
    expect(icon).not.toBeNull();
    expect(icon).toHaveAttribute('aria-hidden', 'true');
  });

  it('should_merge_the_class_name', () => {
    render(<StockBadge state={{ kind: 'inStock' }} className="mt-2" />);
    expect(screen.getByText('In stock').className).toContain('mt-2');
  });

  it('should_use_the_amber_tint_for_low_stock', () => {
    render(<StockBadge state={{ kind: 'low', count: 1 }} />);
    expect(screen.getByText('Only 1 left').className).toContain('bg-amber-tint');
  });

  it('should_style_no_longer_available_like_sold_out', () => {
    render(
      <>
        <StockBadge state={{ kind: 'soldOut' }} />
        <StockBadge state={{ kind: 'gone' }} />
      </>,
    );
    expect(screen.getByText('No longer available').className).toBe(
      screen.getByText('Sold out').className,
    );
  });

  it.each(STATES)('should_have_no_accessibility_violations_for_%j', async (state) => {
    const { container } = render(<StockBadge state={state} />);
    await expectNoA11yViolations(container);
  });
});
