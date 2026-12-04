import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { AdminNav } from './AdminNav';

const ORDER_PATH = '/admin/orders/00000001-0000-4000-8000-000000000001';

function currentLinks() {
  return within(screen.getByRole('navigation', { name: 'Admin' }))
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent);
}

describe('AdminNav', () => {
  it('should_link_to_the_three_admin_pages', async () => {
    const { container } = renderWithRouter(<AdminNav />, '/admin');
    const nav = screen.getByRole('navigation', { name: 'Admin' });
    expect(within(nav).getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/admin');
    expect(within(nav).getByRole('link', { name: 'Orders' })).toHaveAttribute(
      'href',
      '/admin/orders',
    );
    expect(within(nav).getByRole('link', { name: 'AI usage' })).toHaveAttribute(
      'href',
      '/admin/ai-usage',
    );
    await expectNoA11yViolations(container);
  });

  it.each([
    ['/admin', 'Overview'],
    ['/admin/orders', 'Orders'],
    ['/admin/orders?status=CANCELLED', 'Orders'],
    [ORDER_PATH, 'Orders'],
    ['/admin/ai-usage', 'AI usage'],
  ])('should_mark_only_the_current_page_on_%s', (path, current) => {
    renderWithRouter(<AdminNav />, path);
    expect(currentLinks()).toEqual([current]);
  });

  it('should_style_the_current_link_as_selected_with_44px_targets', () => {
    renderWithRouter(<AdminNav />, '/admin/ai-usage');
    const current = screen.getByRole('link', { name: 'AI usage' });
    expect(current).toHaveClass('bg-spruce-tint', 'text-spruce', 'min-h-11');
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveClass('bg-spruce-tint');
    expect(screen.getByRole('list')).toHaveClass('flex-wrap');
  });
});
