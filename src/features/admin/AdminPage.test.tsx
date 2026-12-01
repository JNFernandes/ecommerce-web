import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { AdminPage } from './AdminPage';

describe('AdminPage', () => {
  it('should_show_the_title_heading_and_empty_state', async () => {
    const { container } = render(<AdminPage />);
    expect(document.title).toBe('Admin');
    expect(screen.getByRole('heading', { level: 1, name: 'Admin' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'The admin area is on its way' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Tools for managing the shop will appear here.')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
