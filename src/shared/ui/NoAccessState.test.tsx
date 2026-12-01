import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { NoAccessState } from './NoAccessState';

const DESCRIPTION = 'This page is for administrators.';

describe('NoAccessState', () => {
  it('should_show_a_lock_the_default_title_the_description_and_a_way_home', async () => {
    const { container } = renderWithRouter(<NoAccessState description={DESCRIPTION} />);
    expect(
      screen.getByRole('heading', { level: 2, name: 'You do not have access' }),
    ).toBeInTheDocument();
    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    await expectNoA11yViolations(container);
  });

  it('should_render_a_page_heading_with_a_custom_title_and_home', async () => {
    const { container } = renderWithRouter(
      <NoAccessState
        title="Not for you"
        description={DESCRIPTION}
        homeHref="/orders"
        headingLevel={1}
      />,
    );
    const heading = screen.getByRole('heading', { level: 1, name: 'Not for you' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute(
      'href',
      '/orders',
    );
    await expectNoA11yViolations(container);
  });

  it('should_use_a_neutral_tone_and_not_announce_an_error', () => {
    const { container } = renderWithRouter(<NoAccessState description={DESCRIPTION} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/brick/);
  });
});
