import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearCart, useCartStore } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  inventoryError,
  inventoryHandlers,
  inventoryPending,
  inventoryUrls,
} from '@/shared/test/handlers/inventory';
import { server } from '@/shared/test/server';
import { ProductPage } from './ProductPage';

function renderProduct(entry: InitialEntry) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      { path: '/products/:productId', element: <ProductPage /> },
      { path: '/', element: <p>The shop</p> },
    ],
    { initialEntries: [entry] },
  );
  const result = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...result, router };
}

function stepper(): HTMLInputElement {
  return screen.getByRole('spinbutton', { name: 'Quantity' });
}

function addButton(name: string): HTMLButtonElement {
  return screen.getByRole('button', { name: `Add ${name} to cart` });
}

function cartQuantity(productId: string): number {
  return useCartStore.getState().lines.find((line) => line.productId === productId)?.quantity ?? 0;
}

afterEach(() => {
  vi.useRealTimers();
  clearCart();
  useUiStore.setState({ toasts: [] });
});

describe('ProductPage', () => {
  it('should_show_the_product_name_sku_price_and_stock', async () => {
    server.use(...inventoryHandlers);
    const { container } = renderProduct('/products/SKU-004');
    expect(
      await screen.findByRole('heading', { level: 1, name: '27-inch Monitor' }),
    ).toBeInTheDocument();
    expect(screen.getByText('SKU SKU-004')).toBeInTheDocument();
    expect(screen.getByText('Only 5 left')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.title).toBe('27-inch Monitor | Parcel');
    expect(screen.getByText('€229.00')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_bound_the_stepper_between_1_and_the_available_units', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    renderProduct('/products/SKU-004');
    await screen.findByRole('heading', { level: 1, name: '27-inch Monitor' });
    expect(stepper()).toHaveValue(1);
    expect(stepper()).toHaveAttribute('min', '1');
    expect(stepper()).toHaveAttribute('max', '5');
    expect(screen.getByRole('button', { name: 'Decrease quantity' })).toBeDisabled();
    for (let press = 0; press < 6; press++) {
      const increase = screen.getByRole('button', { name: 'Increase quantity' });
      if (increase.hasAttribute('disabled')) break;
      await user.click(increase);
    }
    expect(stepper()).toHaveValue(5);
    expect(screen.getByRole('button', { name: 'Increase quantity' })).toBeDisabled();
  });

  it('should_add_the_chosen_quantity_and_reset_the_stepper_to_1', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    renderProduct('/products/SKU-001');
    await screen.findByRole('heading', { level: 1, name: 'Wireless Mouse' });
    await user.click(screen.getByRole('button', { name: 'Increase quantity' }));
    await user.click(screen.getByRole('button', { name: 'Increase quantity' }));
    await user.click(addButton('Wireless Mouse'));
    expect(cartQuantity('SKU-001')).toBe(3);
    expect(stepper()).toHaveValue(1);
    const toast = useUiStore.getState().toasts.at(-1);
    expect(toast).toMatchObject({ title: 'Added to cart', description: '3 × Wireless Mouse' });
  });

  it('should_lower_the_stepper_max_by_the_units_already_in_the_cart', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    renderProduct('/products/SKU-004');
    await screen.findByRole('heading', { level: 1, name: '27-inch Monitor' });
    await user.click(screen.getByRole('button', { name: 'Increase quantity' }));
    await user.click(screen.getByRole('button', { name: 'Increase quantity' }));
    await user.click(addButton('27-inch Monitor'));
    expect(cartQuantity('SKU-004')).toBe(3);
    expect(screen.getByText('3 already in your cart.')).toBeInTheDocument();
    expect(stepper()).toHaveAttribute('max', '2');
    expect(addButton('27-inch Monitor')).toBeEnabled();
  });

  it('should_disable_the_stepper_and_button_with_a_reason_when_sold_out', async () => {
    server.use(...inventoryHandlers);
    const { container } = renderProduct('/products/SKU-005');
    await screen.findByRole('heading', { level: 1, name: 'Webcam HD' });
    expect(screen.getByText('Sold out')).toBeInTheDocument();
    expect(stepper()).toBeDisabled();
    const button = addButton('Webcam HD');
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription('This product is sold out.');
    await expectNoA11yViolations(container);
  });

  it('should_disable_the_stepper_and_button_with_a_reason_when_availability_is_unknown', async () => {
    server.use(
      http.get(inventoryUrls.product, () =>
        HttpResponse.json({ id: 'SKU-777', name: 'Mystery Box', availableQuantity: -1 }),
      ),
    );
    renderProduct('/products/SKU-777');
    await screen.findByRole('heading', { level: 1, name: 'Mystery Box' });
    expect(screen.getByText('Availability unknown')).toBeInTheDocument();
    expect(stepper()).toBeDisabled();
    expect(addButton('Mystery Box')).toBeDisabled();
    expect(addButton('Mystery Box')).toHaveAccessibleDescription(
      "Availability is unknown right now, so this product can't be added.",
    );
  });

  it('should_disable_the_stepper_and_button_with_a_reason_when_all_units_are_in_the_cart', async () => {
    server.use(...inventoryHandlers);
    useCartStore.getState().add(
      {
        productId: 'SKU-004',
        name: '27-inch Monitor',
        available: 5,
        unitPrice: { amount: 229, currency: 'EUR' },
      },
      5,
    );
    renderProduct('/products/SKU-004');
    await screen.findByRole('heading', { level: 1, name: '27-inch Monitor' });
    expect(stepper()).toBeDisabled();
    expect(addButton('27-inch Monitor')).toBeDisabled();
    expect(addButton('27-inch Monitor')).toHaveAccessibleDescription(
      'All available units are in your cart.',
    );
    expect(screen.queryByText(/already in your cart/)).not.toBeInTheDocument();
  });

  it('should_show_product_not_found_without_the_id_for_an_unknown_id', async () => {
    server.use(...inventoryHandlers);
    const { container } = renderProduct('/products/SKU-999');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Product not found' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "This product isn't in the shop. It may have been removed, or the link may be wrong.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/SKU-999/)).not.toBeInTheDocument();
    expect(document.title).toBe('Product | Parcel');
    expect(screen.getByRole('link', { name: 'Back to shop' })).toHaveAttribute('href', '/');
    await expectNoA11yViolations(container);
  });

  it('should_show_product_not_found_for_a_refused_id', async () => {
    server.use(inventoryError('product', 400));
    renderProduct('/products/a%2Fb');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Product not found' }),
    ).toBeInTheDocument();
  });

  it('should_show_the_error_state_with_retry_for_a_server_error', async () => {
    let calls = 0;
    server.use(
      http.get(inventoryUrls.product, () => {
        calls++;
        return calls === 1
          ? HttpResponse.json(
              { status: 500 },
              { status: 500, headers: { 'X-Request-Id': 'req-fake-1' } },
            )
          : HttpResponse.json({ id: 'SKU-001', name: 'Wireless Mouse', availableQuantity: 10 });
      }),
    );
    const user = userEvent.setup();
    const { container } = renderProduct('/products/SKU-001');
    expect(
      await screen.findByRole('heading', { level: 2, name: "This product couldn't be loaded" }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Product' })).toBeVisible();
    expect(screen.getByText('req-fake-1')).toBeInTheDocument();
    expect(document.title).toBe('Product | Parcel');
    await expectNoA11yViolations(container);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Wireless Mouse' }),
    ).toBeInTheDocument();
  });

  it('should_show_the_skeleton_after_300_ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.use(inventoryPending('product'));
    const { container } = renderProduct('/products/SKU-001');
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText('Loading the product')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Loading the product');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    vi.useRealTimers();
    await expectNoA11yViolations(container);
  });

  it('should_link_back_to_the_previous_shop_view', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    const { router } = renderProduct({
      pathname: '/products/SKU-002',
      state: { shopSearch: '?q=key&stock=in' },
    });
    await screen.findByRole('heading', { level: 1, name: 'Mechanical Keyboard' });
    const back = screen.getByRole('link', { name: 'Back to shop' });
    expect(back).toHaveAttribute('href', '/?q=key&stock=in');
    await user.click(back);
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.search).toBe('?q=key&stock=in');
  });

  it('should_link_back_to_the_default_shop_for_a_deep_link', async () => {
    server.use(...inventoryHandlers);
    renderProduct('/products/SKU-002');
    await screen.findByRole('heading', { level: 1, name: 'Mechanical Keyboard' });
    expect(screen.getByRole('link', { name: 'Back to shop' })).toHaveAttribute('href', '/');
  });
});
