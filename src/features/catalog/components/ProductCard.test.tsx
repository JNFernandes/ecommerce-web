import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Product } from '@/shared/api/services/inventory';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import { ProductCard } from './ProductCard';

const mouse: Product = {
  id: 'SKU-001',
  name: 'Wireless Mouse',
  availableQuantity: 10,
  price: { amount: 24.99, currency: 'EUR' },
};
const webcam: Product = { id: 'SKU-005', name: 'Webcam HD', availableQuantity: 0 };
const linkState = { shopSearch: '?q=mouse' };

function LocationProbe() {
  const location = useLocation();
  return <output>{`${location.pathname} ${JSON.stringify(location.state)}`}</output>;
}

function renderCard(product: Product, onAdd: (product: Product) => void) {
  return renderWithRouter(
    <>
      <ul>
        <ProductCard product={product} linkState={linkState} onAdd={onAdd} />
      </ul>
      <LocationProbe />
    </>,
  );
}

describe('ProductCard', () => {
  it('should_show_the_sku_name_link_price_stock_and_add_button', async () => {
    const { container } = renderCard(mouse, vi.fn());
    const card = screen.getByRole('article');
    const heading = within(card).getByRole('heading', { level: 2, name: 'Wireless Mouse' });
    const link = within(heading).getByRole('link', { name: 'Wireless Mouse' });
    expect(link).toHaveAttribute('href', '/products/SKU-001');
    expect(within(card).getByText('SKU SKU-001')).toBeInTheDocument();
    expect(within(card).getByText('In stock')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Add Wireless Mouse to cart' })).toBeEnabled();
    expect(within(card).getByText('€24.99')).toBeInTheDocument();
    expect(card).toHaveTextContent('Price €24.99');
    await expectNoA11yViolations(container);
  });

  it.each([
    ['no price', null],
    ['an unsupported currency', { amount: 5, currency: 'XYZ' }],
  ])('should_show_price_unavailable_for_%s', (_label, price) => {
    renderCard({ ...mouse, price }, vi.fn());
    expect(screen.getByText('Price unavailable')).toBeInTheDocument();
    expect(screen.queryByText(/€/)).not.toBeInTheDocument();
  });

  it('should_encode_the_id_in_the_product_link', () => {
    renderCard({ id: 'a/b', name: 'Odd Product', availableQuantity: 3 }, vi.fn());
    expect(screen.getByRole('link', { name: 'Odd Product' })).toHaveAttribute(
      'href',
      '/products/a%2Fb',
    );
  });

  it('should_carry_the_shop_search_in_the_link_state', async () => {
    const user = userEvent.setup();
    renderCard(mouse, vi.fn());
    await user.click(screen.getByRole('link', { name: 'Wireless Mouse' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      '/products/SKU-001 {"shopSearch":"?q=mouse"}',
    );
  });

  it('should_call_on_add_with_the_product', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn<(product: Product) => void>();
    renderCard(mouse, onAdd);
    await user.click(screen.getByRole('button', { name: 'Add Wireless Mouse to cart' }));
    expect(onAdd).toHaveBeenCalledWith(mouse);
  });

  it('should_disable_add_and_dim_the_plate_when_sold_out', async () => {
    const { container } = renderCard(webcam, vi.fn());
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Webcam HD to cart' })).toBeDisabled();
    expect(container.querySelector('[aria-hidden="true"].bg-bone')).not.toBeNull();
    await expectNoA11yViolations(container);
  });

  it('should_disable_add_without_dimming_when_availability_is_unknown', () => {
    const { container } = renderCard(
      { id: 'SKU-009', name: 'Mystery Box', availableQuantity: -1 },
      vi.fn(),
    );
    expect(screen.getByText('Availability unknown')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Mystery Box to cart' })).toBeDisabled();
    expect(container.querySelector('[aria-hidden="true"].bg-bone')).toBeNull();
  });
});
