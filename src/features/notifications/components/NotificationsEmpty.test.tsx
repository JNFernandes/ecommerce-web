import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { NotificationsEmpty } from './NotificationsEmpty';

describe('NotificationsEmpty', () => {
  it('should_say_there_are_no_notifications_and_link_to_the_shop', async () => {
    const { container } = renderWithRouter(<NotificationsEmpty />);
    expect(screen.getByRole('heading', { level: 2, name: 'No notifications yet' })).toBeVisible();
    expect(screen.getByText('Updates about your orders appear here.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });
});
