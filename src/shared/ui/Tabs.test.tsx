import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { tabIdOf } from './tabIds';
import { Tabs } from './Tabs';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'cancelled', label: 'Cancelled' },
] as const;

function Harness({ onSelect }: { readonly onSelect?: (id: string) => void }) {
  const [selected, setSelected] = useState('all');
  return (
    <>
      <Tabs
        label="Filter orders"
        tabs={TABS}
        selected={selected}
        onSelect={(id) => {
          setSelected(id);
          onSelect?.(id);
        }}
        panelId="orders-panel"
      />
      <div role="tabpanel" id="orders-panel" aria-labelledby={tabIdOf('orders-panel', selected)}>
        Panel for {selected}
      </div>
    </>
  );
}

const tab = (name: string) => screen.getByRole('tab', { name });

describe('Tabs', () => {
  it('should_render_a_labelled_tab_list_that_controls_the_panel', async () => {
    const { container } = render(<Harness />);
    const list = screen.getByRole('tablist', { name: 'Filter orders' });
    expect(list).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    expect(tab('All')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Active')).toHaveAttribute('aria-selected', 'false');
    for (const element of screen.getAllByRole('tab')) {
      expect(element).toHaveAttribute('aria-controls', 'orders-panel');
    }
    expect(screen.getByRole('tabpanel', { name: 'All' })).toHaveTextContent('Panel for all');
    await expectNoA11yViolations(container);
  });

  it('should_have_one_tab_stop_on_the_selected_tab', async () => {
    render(<Harness />);
    expect(tab('All')).toHaveAttribute('tabindex', '0');
    expect(tab('Active')).toHaveAttribute('tabindex', '-1');
    await userEvent.tab();
    expect(tab('All')).toHaveFocus();
    await userEvent.tab();
    expect(tab('All')).not.toHaveFocus();
  });

  it('should_move_and_select_with_the_arrow_keys_wrapping_at_the_ends', async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await userEvent.tab();
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Active')).toHaveFocus();
    expect(tab('Active')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Active')).toHaveAttribute('tabindex', '0');
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(tab('Cancelled')).toHaveFocus();
    expect(tab('Cancelled')).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('All')).toHaveFocus();
    expect(onSelect.mock.calls.map(([id]) => id as string)).toEqual([
      'active',
      'all',
      'cancelled',
      'all',
    ]);
  });

  it('should_jump_to_the_first_and_last_tab_with_home_and_end', async () => {
    render(<Harness />);
    await userEvent.tab();
    await userEvent.keyboard('{End}');
    expect(tab('Cancelled')).toHaveFocus();
    expect(tab('Cancelled')).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Home}');
    expect(tab('All')).toHaveFocus();
    expect(tab('All')).toHaveAttribute('aria-selected', 'true');
  });

  it('should_select_on_click', async () => {
    render(<Harness />);
    await userEvent.click(tab('Confirmed'));
    expect(tab('Confirmed')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel for confirmed');
  });

  it('should_not_tell_the_selected_tab_by_colour_alone', () => {
    render(<Harness />);
    expect(tab('All')).toHaveClass('font-semibold', 'border-spruce', 'min-h-11');
    expect(tab('Active')).not.toHaveClass('font-semibold');
    expect(tab('Active')).toHaveClass('border-transparent', 'min-h-11');
  });
});
