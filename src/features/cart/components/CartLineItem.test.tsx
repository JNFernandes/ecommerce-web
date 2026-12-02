import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CartLine } from '@/shared/lib/cart';
import { formatMoney } from '@/shared/lib/money';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { CartLineItem } from './CartLineItem';

const monitor: CartLine = {
  productId: 'SKU-004',
  name: '27-inch Monitor',
  quantity: 2,
  available: 5,
  unitPrice: { amount: 229, currency: 'EUR' },
};

function renderLine(
  line: CartLine = monitor,
  extra: Partial<Parameters<typeof CartLineItem>[0]> = {},
) {
  const onQuantityChange = vi.fn();
  const onRemove = vi.fn();
  const view = renderWithRouter(
    <ol>
      <CartLineItem
        line={line}
        onQuantityChange={onQuantityChange}
        onRemove={onRemove}
        {...extra}
      />
    </ol>,
  );
  return { ...view, onQuantityChange, onRemove };
}

describe('CartLineItem', () => {
  it('should_show_the_line_as_an_article_named_by_the_product', async () => {
    const { container } = renderLine();
    expect(await screen.findByRole('article', { name: '27-inch Monitor' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '27-inch Monitor' })).toHaveAttribute(
      'href',
      '/products/SKU-004',
    );
    expect(screen.getByText('SKU SKU-004')).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('2M');
    await expectNoA11yViolations(container);
  });

  it('should_encode_the_product_id_in_the_link', async () => {
    renderLine({ ...monitor, productId: 'SKU/1 ?x' });
    expect(await screen.findByRole('link', { name: '27-inch Monitor' })).toHaveAttribute(
      'href',
      '/products/SKU%2F1%20%3Fx',
    );
  });

  it('should_label_the_stepper_and_cap_it_at_the_known_stock', async () => {
    const { onQuantityChange } = renderLine({ ...monitor, quantity: 5 });
    const input = await screen.findByRole('spinbutton', { name: 'Quantity of 27-inch Monitor' });
    expect(input).toHaveValue(5);
    expect(input).toHaveAttribute('max', '5');
    expect(screen.getByRole('button', { name: /increase/i })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /decrease/i }));
    expect(onQuantityChange).toHaveBeenCalledWith(4);
  });

  it('should_remove_the_line_with_a_named_remove_button', async () => {
    const ref = createRef<HTMLButtonElement>();
    const { onRemove } = renderLine(monitor, { removeButtonRef: ref });
    const remove = await screen.findByRole('button', { name: 'Remove 27-inch Monitor' });
    expect(remove).toHaveTextContent('Remove');
    expect(ref.current).toBe(remove);
    await userEvent.click(remove);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it('should_show_no_badge_and_no_checking_text_by_default', async () => {
    renderLine();
    const input = await screen.findByRole('spinbutton', { name: 'Quantity of 27-inch Monitor' });
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(screen.queryByText(/left|unknown|no longer|checking/i)).not.toBeInTheDocument();
  });

  it('should_link_the_low_stock_badge_to_the_stepper', async () => {
    const { container } = renderLine(monitor, { badge: { kind: 'low', count: 3 } });
    const input = await screen.findByRole('spinbutton', { name: 'Quantity of 27-inch Monitor' });
    const badgeId = input.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(badgeId)).toHaveTextContent('Only 3 left');
    expect(input).toHaveAccessibleDescription('Only 3 left');
    await expectNoA11yViolations(container);
  });

  it('should_show_availability_unknown_with_the_stepper', async () => {
    const { container } = renderLine(monitor, { badge: { kind: 'unknown' } });
    expect(
      await screen.findByRole('spinbutton', { name: 'Quantity of 27-inch Monitor' }),
    ).toHaveAccessibleDescription('Availability unknown');
    await expectNoA11yViolations(container);
  });

  it('should_offer_only_remove_for_an_unavailable_line', async () => {
    const { container } = renderLine(monitor, { badge: { kind: 'gone' }, unavailable: true });
    expect(await screen.findByText('No longer available')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /increase|decrease/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove 27-inch Monitor' })).toBeEnabled();
    expect(container.querySelector('[aria-hidden="true"]')).toHaveClass('bg-bone');
    await expectNoA11yViolations(container);
  });

  it('should_show_checking_availability_when_asked', async () => {
    const { container } = renderLine(monitor, { checking: true });
    expect(await screen.findByText('Checking availability…')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_let_a_long_name_wrap', async () => {
    const name = 'An extraordinarily long product name that keeps going well past the line width';
    const { container } = renderLine({ ...monitor, name });
    expect(await screen.findByRole('heading', { level: 2, name })).toHaveClass('break-words');
    await expectNoA11yViolations(container);
  });

  it('should_show_the_unit_price', async () => {
    const { container } = renderLine();
    const price = await screen.findByText(formatMoney({ amount: 229, currency: 'EUR' }));
    expect(price.parentElement).toHaveTextContent(
      `Unit price ${formatMoney({ amount: 229, currency: 'EUR' })}`,
    );
    expect(screen.queryByText('Price unavailable')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_say_the_price_is_unavailable_without_a_price', async () => {
    const { container } = renderLine({ ...monitor, unitPrice: null });
    expect(await screen.findByText('Price unavailable')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });
});
