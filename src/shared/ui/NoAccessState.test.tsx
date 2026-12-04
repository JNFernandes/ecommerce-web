import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { NoAccessActions, NoAccessState } from './NoAccessState';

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

  it('should_render_the_actions_under_the_description_instead_of_the_home_link', async () => {
    const { container } = renderWithRouter(
      <NoAccessState
        description={DESCRIPTION}
        actions={<button type="button">Custom action</button>}
      />,
    );
    const action = screen.getByRole('button', { name: 'Custom action' });
    expect(
      screen.getByText(DESCRIPTION).compareDocumentPosition(action) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Go to the home page' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_render_nothing_extra_without_actions', async () => {
    const { container } = renderWithRouter(<NoAccessState description={DESCRIPTION} />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_offer_the_shop_and_no_back_button_without_history', async () => {
    window.history.replaceState(null, '');
    const { container } = renderWithRouter(
      <NoAccessState description={DESCRIPTION} actions={<NoAccessActions />} />,
    );
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('button', { name: 'Go back' })).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_offer_go_back_when_there_is_a_previous_page', async () => {
    window.history.replaceState({ idx: 1 }, '');
    const { container } = renderWithRouter(
      <NoAccessState description={DESCRIPTION} actions={<NoAccessActions />} />,
    );
    expect(screen.getByRole('link', { name: 'Go to the shop' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go back' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
    window.history.replaceState(null, '');
  });

  it('should_use_a_neutral_tone_and_not_announce_an_error', () => {
    const { container } = renderWithRouter(<NoAccessState description={DESCRIPTION} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/brick/);
  });
});
