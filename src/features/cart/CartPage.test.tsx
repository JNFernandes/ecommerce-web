import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { CartPage } from './CartPage';

describe('CartPage', () => {
  it('should_show_the_title_heading_and_empty_state', async () => {
    const { container } = render(<CartPage />);
    expect(document.title).toBe('Your cart');
    expect(screen.getByRole('heading', { level: 1, name: 'Your cart' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Your cart is empty' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Products you add will show up here.')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
