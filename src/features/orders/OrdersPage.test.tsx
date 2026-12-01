import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { OrdersPage } from './OrdersPage';

describe('OrdersPage', () => {
  it('should_show_the_title_heading_and_empty_state', async () => {
    const { container } = render(<OrdersPage />);
    expect(document.title).toBe('Your orders');
    expect(screen.getByRole('heading', { level: 1, name: 'Your orders' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'No orders yet' })).toBeInTheDocument();
    expect(
      screen.getByText('Orders you place will show up here with their live status.'),
    ).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
