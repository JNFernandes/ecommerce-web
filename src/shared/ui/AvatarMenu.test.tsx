import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { AvatarMenu } from './AvatarMenu';

function setup() {
  const onSignOut = vi.fn();
  const onSettings = vi.fn();
  const user = userEvent.setup();
  const result = render(
    <div>
      <AvatarMenu
        initials="AL"
        name="Ada Lovelace"
        items={[
          { label: 'Settings', onSelect: onSettings },
          { label: 'Sign out', onSelect: onSignOut },
        ]}
      />
      <button type="button">Outside</button>
    </div>,
  );
  const button = screen.getByRole('button', { name: 'Account menu for Ada Lovelace, initials AL' });
  return { ...result, user, button, onSignOut, onSettings };
}

describe('AvatarMenu', () => {
  it('should_render_a_closed_menu_button_with_visible_initials', async () => {
    const { button, container } = setup();
    expect(button).toHaveTextContent('AL');
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_open_on_click_and_show_the_name_as_a_label_not_an_item', async () => {
    const { button, user, container } = setup();
    await user.click(button);
    const menu = screen.getByRole('menu', { name: 'Ada Lovelace' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-controls', menu.id);
    expect(screen.getByText('Ada Lovelace')).not.toHaveAttribute('role');
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Settings',
      'Sign out',
    ]);
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toHaveFocus();
    await expectNoA11yViolations(container);
  });

  it.each(['{Enter}', ' ', '{ArrowDown}'])(
    'should_open_with_%s_and_focus_the_first_item',
    async (key) => {
      const { button, user } = setup();
      button.focus();
      await user.keyboard(key);
      expect(screen.getByRole('menu')).toBeInTheDocument();
      expect(screen.getByRole('menuitem', { name: 'Settings' })).toHaveFocus();
    },
  );

  it('should_open_with_arrow_up_and_focus_the_last_item', async () => {
    const { button, user } = setup();
    button.focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toHaveFocus();
  });

  it('should_wrap_arrows_and_jump_with_home_and_end', async () => {
    const { button, user } = setup();
    button.focus();
    await user.keyboard('{ArrowDown}');
    const settings = screen.getByRole('menuitem', { name: 'Settings' });
    const signOut = screen.getByRole('menuitem', { name: 'Sign out' });
    await user.keyboard('{ArrowDown}');
    expect(signOut).toHaveFocus();
    expect(signOut).toHaveAttribute('tabindex', '0');
    expect(settings).toHaveAttribute('tabindex', '-1');
    await user.keyboard('{ArrowDown}');
    expect(settings).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(signOut).toHaveFocus();
    await user.keyboard('{Home}');
    expect(settings).toHaveFocus();
    await user.keyboard('{End}');
    expect(signOut).toHaveFocus();
  });

  it('should_close_on_escape_and_return_focus_to_the_button', async () => {
    const { button, user } = setup();
    await user.click(button);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('should_close_on_tab', async () => {
    const { button, user } = setup();
    await user.click(button);
    await user.tab();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('should_close_on_an_outside_click', async () => {
    const { button, user } = setup();
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('should_close_when_the_button_is_clicked_again', async () => {
    const { button, user } = setup();
    await user.click(button);
    await user.click(button);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('should_call_on_select_and_close_when_an_item_is_chosen', async () => {
    const { button, user, onSignOut, onSettings } = setup();
    await user.click(button);
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(onSettings).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('should_select_an_item_by_keyboard', async () => {
    const { button, user, onSignOut } = setup();
    button.focus();
    await user.keyboard('{ArrowUp}{Enter}');
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(button).toHaveFocus();
  });
});
