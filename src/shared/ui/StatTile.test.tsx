import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { StatTile, type StatTileProps } from './StatTile';

function renderTile(props: StatTileProps) {
  return renderWithRouter(
    <dl>
      <StatTile {...props} />
    </dl>,
  );
}

describe('StatTile', () => {
  it('should_pair_the_label_and_the_value', async () => {
    const { container } = renderTile({ label: 'Calls', value: '51,234' });
    expect(screen.getByRole('term')).toHaveTextContent('Calls');
    const [value] = screen.getAllByRole('definition');
    expect(value).toHaveTextContent('51,234');
    expect(value).toHaveClass('tabular-nums');
    await expectNoA11yViolations(container);
  });

  it('should_read_a_missing_value_as_not_available', async () => {
    const { container } = renderTile({ label: 'Guardrail blocks', value: null });
    expect(screen.getByText('—')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('not available')).toHaveClass('sr-only');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_hint_and_the_link', async () => {
    const { container } = renderTile({
      label: 'Calls',
      value: '0',
      hint: 'today (UTC)',
      href: '/admin/ai-usage',
      linkLabel: 'View AI usage',
    });
    expect(screen.getByText('today (UTC)')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'View AI usage' });
    expect(link).toHaveAttribute('href', '/admin/ai-usage');
    expect(link).toHaveClass('min-h-11');
    await expectNoA11yViolations(container);
  });

  it('should_name_the_link_view_details_by_default', () => {
    renderTile({ label: 'Calls', value: '1', href: '/x' });
    expect(screen.getByRole('link', { name: 'View details' })).toBeInTheDocument();
  });

  it('should_have_no_link_or_hint_unless_given', () => {
    renderTile({ label: 'Calls', value: '1' });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getAllByRole('definition')).toHaveLength(1);
  });
});
