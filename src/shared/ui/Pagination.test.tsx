import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { Pagination } from './Pagination';

const hrefFor = (page: number) => (page === 1 ? '/?q=key' : `/?q=key&page=${page}`);

function renderPagination(page: number, pageCount: number, label?: string) {
  return renderWithRouter(
    <Pagination
      page={page}
      pageCount={pageCount}
      hrefFor={hrefFor}
      {...(label === undefined ? {} : { label })}
    />,
  );
}

/** Visible items of the list in order: page numbers, "…", Previous and Next. */
function items(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Pages' });
  return [...nav.querySelectorAll('li')].map((item) => item.textContent.trim());
}

describe('Pagination', () => {
  it.each([0, 1])('should_render_nothing_for_%s_pages', (pageCount) => {
    const { container } = renderPagination(1, pageCount);
    expect(container).toBeEmptyDOMElement();
  });

  it('should_link_every_page_and_mark_the_current_one', async () => {
    const { container } = renderPagination(2, 3);
    const nav = screen.getByRole('navigation', { name: 'Pages' });
    expect(within(nav).getByRole('link', { name: 'Page 1' })).toHaveAttribute('href', '/?q=key');
    const current = within(nav).getByRole('link', { name: 'Page 2' });
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current).toHaveTextContent('2');
    expect(within(nav).getByRole('link', { name: 'Page 3' })).toHaveAttribute(
      'href',
      '/?q=key&page=3',
    );
    expect(within(nav).getByRole('link', { name: 'Page 1' })).not.toHaveAttribute('aria-current');
    expect(within(nav).getByRole('link', { name: 'Previous' })).toHaveAttribute('href', '/?q=key');
    expect(within(nav).getByRole('link', { name: 'Next' })).toHaveAttribute(
      'href',
      '/?q=key&page=3',
    );
    await expectNoA11yViolations(container);
  });

  it('should_omit_previous_on_the_first_page', () => {
    renderPagination(1, 3);
    expect(screen.queryByRole('link', { name: 'Previous' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Next' })).toHaveAttribute('href', '/?q=key&page=2');
  });

  it('should_omit_next_on_the_last_page', () => {
    renderPagination(3, 3);
    expect(screen.queryByRole('link', { name: 'Next' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/?q=key&page=2',
    );
  });

  it('should_collapse_a_long_range_around_the_current_page', async () => {
    const { container } = renderPagination(6, 12);
    expect(items()).toEqual(['Previous', '1', '…', '5', '6', '7', '…', '12', 'Next']);
    await expectNoA11yViolations(container);
  });

  it('should_collapse_a_long_range_at_either_end', () => {
    const first = renderPagination(1, 12);
    expect(items()).toEqual(['1', '2', '…', '12', 'Next']);
    first.unmount();
    renderPagination(12, 12);
    expect(items()).toEqual(['Previous', '1', '…', '11', '12']);
  });

  it('should_hide_the_ellipsis_from_assistive_technology', () => {
    renderPagination(6, 12);
    for (const ellipsis of screen.getAllByText('…')) {
      expect(ellipsis.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it('should_make_every_link_at_least_44_px', () => {
    renderPagination(2, 3);
    for (const link of screen.getAllByRole('link')) {
      expect(link.className).toMatch(/\b(size-11|min-h-11)\b/);
      expect(link.className).toMatch(/\b(size-11|min-w-11)\b/);
    }
  });

  it('should_accept_a_custom_label', () => {
    renderPagination(1, 2, 'Order pages');
    expect(screen.getByRole('navigation', { name: 'Order pages' })).toBeInTheDocument();
  });
});
