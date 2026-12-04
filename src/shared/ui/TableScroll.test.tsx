import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { TableScroll } from './TableScroll';

function renderTable() {
  return render(
    <TableScroll label="Fake table">
      <table>
        <caption>Fake rows</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Fake</td>
            <td>1</td>
          </tr>
        </tbody>
      </table>
    </TableScroll>,
  );
}

describe('TableScroll', () => {
  it('should_wrap_its_table_in_a_named_scrolling_region', async () => {
    const { container } = renderTable();
    const region = screen.getByRole('region', { name: 'Fake table' });
    expect(region).toHaveClass('overflow-x-auto');
    expect(within(region).getByRole('table', { name: 'Fake rows' })).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_contain_visually_hidden_text_so_it_never_widens_the_page', () => {
    renderTable();
    // `sr-only` text is absolutely positioned: without a positioned region it escapes the scroll
    // container and the page scrolls sideways at 360 px.
    expect(screen.getByRole('region', { name: 'Fake table' })).toHaveClass('relative');
  });

  it('should_take_keyboard_focus_so_it_can_scroll_with_the_arrows', async () => {
    const user = userEvent.setup();
    renderTable();
    await user.tab();
    expect(screen.getByRole('region', { name: 'Fake table' })).toHaveFocus();
  });
});
