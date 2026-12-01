import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { NotificationsPage } from './NotificationsPage';

describe('NotificationsPage', () => {
  it('should_show_the_title_heading_and_empty_state', async () => {
    const { container } = render(<NotificationsPage />);
    expect(document.title).toBe('Notifications');
    expect(screen.getByRole('heading', { level: 1, name: 'Notifications' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'No notifications yet' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Updates about your orders will show up here.')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
