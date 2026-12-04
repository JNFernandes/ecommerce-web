import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRAND } from '@/shared/lib/brand';
import { clearCart, useCartCount } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  catalogFixture,
  inventoryError,
  inventoryHandlers,
  inventoryInvalid,
  inventoryPending,
  inventoryUrls,
  productsFixture,
} from '@/shared/test/handlers/inventory';
import { server } from '@/shared/test/server';
import { AppHeader } from '@/shared/ui/AppHeader';
import { ToastRegion } from '@/shared/ui/Toast';
import { ShopPage } from './ShopPage';

/** The Shop inside the parts of the layout US4 touches: the header cart and the toasts. */
function ShopWithLayout() {
  const count = useCartCount();
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);
  return (
    <>
      <AppHeader
        brand={BRAND}
        nav={[{ to: '/', label: 'Shop' }]}
        signInHref="/sign-in"
        cart={{ href: '/cart', count }}
        account={null}
      />
      <main>
        <ShopPage />
      </main>
      <ToastRegion toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

function renderShop(path = '/', { withLayout = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const element = withLayout ? <ShopWithLayout /> : <ShopPage />;
  const router = createMemoryRouter([{ path: '*', element }], {
    initialEntries: [path],
  });
  const result = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...result, router };
}

function cardNames(): string[] {
  return screen
    .getAllByRole('article')
    .map((card) => within(card).getByRole('heading', { level: 2 }).textContent);
}

afterEach(() => {
  vi.useRealTimers();
  clearCart();
  useUiStore.setState({ toasts: [] });
});

describe('ShopPage', () => {
  it('should_show_the_five_seeded_products_in_catalog_order', async () => {
    server.use(...inventoryHandlers);
    const { container } = renderShop();
    expect(await screen.findByRole('heading', { level: 2, name: 'Wireless Mouse' })).toBeVisible();
    expect(cardNames()).toEqual([
      'Wireless Mouse',
      'Mechanical Keyboard',
      'USB-C Hub',
      '27-inch Monitor',
      'Webcam HD',
    ]);
    expect(screen.getByRole('list')).toBeInTheDocument();
    expect(screen.getByText('Only 5 left')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_5_products_as_the_count', async () => {
    server.use(...inventoryHandlers);
    renderShop();
    expect(await screen.findByText('5 products')).toHaveAttribute('role', 'status');
  });

  it('should_show_1_product_in_the_singular', async () => {
    server.use(...catalogFixture(productsFixture.slice(0, 1)));
    renderShop();
    expect(await screen.findByText('1 product')).toBeInTheDocument();
  });

  it('should_show_sold_out_with_a_disabled_add_to_cart_button', async () => {
    server.use(...inventoryHandlers);
    renderShop();
    const webcam = (await screen.findByRole('heading', { level: 2, name: 'Webcam HD' })).closest(
      'article',
    );
    expect(webcam).not.toBeNull();
    const card = within(webcam as HTMLElement);
    expect(card.getByText('Sold out')).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Add Webcam HD to cart' })).toBeDisabled();
  });

  it('should_show_nothing_before_300_ms_then_the_grid_skeleton', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    server.use(inventoryPending('list'));
    const { container } = renderShop();
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Shop' })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(screen.queryByText('Loading products')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Loading products');
    expect(screen.queryByText(/^\d+ products?$/)).not.toBeInTheDocument();
    vi.useRealTimers();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_empty_catalog_state_without_search_controls', async () => {
    server.use(...catalogFixture([]));
    const { container } = renderShop();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No products yet' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Products will appear here as soon as the shop adds them.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_error_state_with_retry_and_the_request_reference', async () => {
    server.use(inventoryError('list', 500, { 'X-Request-Id': 'req-fake-1' }));
    const { container } = renderShop();
    expect(
      await screen.findByRole('heading', { level: 2, name: "Products couldn't be loaded" }),
    ).toBeInTheDocument();
    expect(screen.getByText('Check your connection and try again.')).toBeInTheDocument();
    expect(screen.getByText('req-fake-1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/^\d+ products?$/)).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_error_state_for_an_unreadable_answer', async () => {
    server.use(inventoryInvalid('list'));
    renderShop();
    expect(
      await screen.findByRole('heading', { level: 2, name: "Products couldn't be loaded" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByText('Wireless Mouse')).not.toBeInTheDocument();
  });

  it('should_reload_products_when_retry_is_pressed', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.get(inventoryUrls.list, () => {
        calls++;
        return calls === 1
          ? HttpResponse.json({ status: 500 }, { status: 500 })
          : HttpResponse.json({ items: productsFixture, total: 5, limit: 200, offset: 0 });
      }),
    );
    renderShop();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('5 products')).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('should_have_one_h1_and_the_shop_title', async () => {
    server.use(...inventoryHandlers);
    renderShop();
    await screen.findByText('5 products');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Shop' })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    expect(document.title).toBe('Shop | Parcel');
  });
});

describe('ShopPage add to cart', () => {
  function addButton(name: string) {
    return screen.getByRole('button', { name: `Add ${name} to cart` });
  }

  it('should_add_a_product_and_update_the_header_count', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    const { container } = renderShop('/', { withLayout: true });
    expect(await screen.findByRole('link', { name: 'Cart' })).toBeInTheDocument();
    await screen.findByText('5 products');
    await user.click(addButton('Wireless Mouse'));

    const toasts = screen.getByRole('region', { name: 'Notifications' });
    expect(within(toasts).getByText('Added to cart')).toBeInTheDocument();
    expect(within(toasts).getByText('1 × Wireless Mouse')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('status')).toHaveTextContent(
      'Cart, 1 item',
    );
    await expectNoA11yViolations(container);
  });

  it('should_restore_the_count_when_undo_is_pressed', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    renderShop('/', { withLayout: true });
    await screen.findByText('5 products');
    await user.click(addButton('Wireless Mouse'));
    await user.click(screen.getByRole('button', { name: 'Undo: Added to cart' }));

    expect(screen.getByRole('link', { name: 'Cart' })).toBeInTheDocument();
    expect(within(screen.getByRole('banner')).getByRole('status')).toHaveTextContent(
      'Cart is empty',
    );
    expect(screen.queryByText('Added to cart')).not.toBeInTheDocument();
  });

  it('should_stop_at_the_known_stock_and_say_all_units_are_in_the_cart', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    renderShop('/', { withLayout: true });
    await screen.findByText('5 products');
    for (let press = 0; press < 6; press++) await user.click(addButton('27-inch Monitor'));

    expect(screen.getByRole('link', { name: 'Cart, 5 items' })).toBeInTheDocument();
    const toasts = screen.getByRole('region', { name: 'Notifications' });
    expect(
      within(toasts).getByText('All available units of 27-inch Monitor are in your cart'),
    ).toBeInTheDocument();
    expect(within(toasts).queryByText('Added to cart')).not.toBeInTheDocument();
    expect(within(toasts).queryByRole('button', { name: /Undo/ })).not.toBeInTheDocument();
  });
});

/** `count` fake products, `Item 1` … `Item {count}`, in id order. */
function generated(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `GEN-${String(index + 1).padStart(3, '0')}`,
    name: `Item ${index + 1}`,
    availableQuantity: 10,
    price: { amount: 10, currency: 'EUR' },
  }));
}

function searchBox(): HTMLInputElement {
  return screen.getByRole('searchbox', { name: 'Search products' });
}

function inStockOnly(): HTMLInputElement {
  return screen.getByRole('checkbox', { name: 'In stock only' });
}

function sortBy(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: 'Sort by' });
}

/**
 * Types into the search field and lets it settle. Fake timers drive the 250 ms debounce; typing
 * uses `fireEvent` because Testing Library's async wrapper waits on a timer fake timers hold.
 */
async function typeAndSettle(text: string) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const box = searchBox();
  act(() => {
    box.focus();
  });
  for (let length = 1; length <= text.length; length++) {
    fireEvent.change(box, { target: { value: text.slice(0, length) } });
  }
  act(() => {
    vi.advanceTimersByTime(249);
  });
  const before = screen.getByRole('status').textContent;
  await act(async () => {
    vi.advanceTimersByTime(1);
    await Promise.resolve();
  });
  vi.useRealTimers();
  return { before };
}

describe('ShopPage search, filter, sort and pages', () => {
  it('should_filter_by_search_after_the_input_settles_and_announce_the_count', async () => {
    server.use(...inventoryHandlers);
    const { router } = renderShop();
    await screen.findByText('5 products');
    const { before } = await typeAndSettle('key');
    expect(before).toBe('5 products');
    expect(await screen.findByText('1 product')).toHaveAttribute('role', 'status');
    expect(cardNames()).toEqual(['Mechanical Keyboard']);
    expect(router.state.location.search).toBe('?q=key');
  });

  it('should_keep_focus_in_search_while_typing', async () => {
    server.use(...inventoryHandlers);
    renderShop();
    await screen.findByText('5 products');
    const box = searchBox();
    await typeAndSettle('mouse');
    expect(await screen.findByText('1 product')).toBeInTheDocument();
    expect(box).toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(box).toHaveValue('mouse');
  });

  it('should_hide_sold_out_products_when_in_stock_only_is_ticked', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    const { router, container } = renderShop();
    await screen.findByText('5 products');
    await user.click(inStockOnly());
    expect(await screen.findByText('4 products')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Webcam HD' })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?stock=in');
    await expectNoA11yViolations(container);
  });

  it('should_order_by_name_z_to_a_and_restore_catalog_order_with_featured', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    renderShop();
    await screen.findByText('5 products');
    expect(
      within(sortBy())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Featured', 'Name A–Z', 'Name Z–A']);
    await user.selectOptions(sortBy(), 'Name Z–A');
    expect(cardNames()).toEqual([
      'Wireless Mouse',
      'Webcam HD',
      'USB-C Hub',
      'Mechanical Keyboard',
      '27-inch Monitor',
    ]);
    await user.selectOptions(sortBy(), 'Featured');
    expect(cardNames()).toEqual([
      'Wireless Mouse',
      'Mechanical Keyboard',
      'USB-C Hub',
      '27-inch Monitor',
      'Webcam HD',
    ]);
  });

  it('should_show_no_matches_with_clear_filters_that_resets_the_view_and_focuses_search', async () => {
    server.use(...inventoryHandlers);
    const user = userEvent.setup();
    const { router, container } = renderShop('/?q=zzz&stock=in');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No products match your search' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Try a different name or SKU, or show products that are sold out.'),
    ).toBeInTheDocument();
    expect(screen.getByText('0 products')).toBeInTheDocument();
    await expectNoA11yViolations(container);

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('5 products')).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(searchBox()).toHaveValue('');
    expect(searchBox()).toHaveFocus();
    expect(inStockOnly()).not.toBeChecked();
  });

  it('should_restore_the_view_from_the_address', async () => {
    server.use(...inventoryHandlers);
    renderShop('/?q=key&stock=in&sort=name-desc');
    expect(await screen.findByText('1 product')).toBeInTheDocument();
    expect(searchBox()).toHaveValue('key');
    expect(inStockOnly()).toBeChecked();
    expect(sortBy()).toHaveValue('name-desc');
    expect(cardNames()).toEqual(['Mechanical Keyboard']);
  });

  it('should_fall_back_to_defaults_for_malformed_params', async () => {
    server.use(...inventoryHandlers);
    const { router } = renderShop('/?sort=price&page=abc&stock=yes&x=1');
    expect(await screen.findByText('5 products')).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(searchBox()).toHaveValue('');
    expect(inStockOnly()).not.toBeChecked();
    expect(sortBy()).toHaveValue('featured');
  });

  it('should_paginate_30_products_and_return_to_page_1_when_sorting', async () => {
    server.use(...catalogFixture(generated(30)));
    const user = userEvent.setup();
    const { router, container } = renderShop();
    expect(await screen.findByText('30 products')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(24);
    const pages = screen.getByRole('navigation', { name: 'Pages' });
    expect(within(pages).getByRole('link', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoA11yViolations(container);

    await user.click(within(pages).getByRole('link', { name: 'Page 2' }));
    expect(router.state.location.search).toBe('?page=2');
    expect(screen.getAllByRole('article')).toHaveLength(6);
    expect(cardNames()[0]).toBe('Item 25');

    await user.selectOptions(sortBy(), 'Name A–Z');
    expect(router.state.location.search).toBe('?sort=name-asc');
    expect(screen.getAllByRole('article')).toHaveLength(24);
  });

  it('should_move_focus_to_the_result_count_after_a_page_change', async () => {
    server.use(...catalogFixture(generated(30)));
    const user = userEvent.setup();
    renderShop();
    await screen.findByText('30 products');
    await user.click(screen.getByRole('link', { name: 'Next' }));
    expect(screen.getByText('30 products')).toHaveFocus();
  });

  it('should_show_the_truncation_note_for_250_products', async () => {
    server.use(...catalogFixture(generated(200), 250));
    renderShop();
    expect(await screen.findByText('200 products')).toBeInTheDocument();
    expect(
      screen.getByText('Showing the first 200 of 250 products. Search and filters apply to these.'),
    ).toBeInTheDocument();
  });

  it('should_not_show_the_truncation_note_for_the_whole_catalog', async () => {
    server.use(...inventoryHandlers);
    renderShop();
    await screen.findByText('5 products');
    expect(screen.queryByText(/Showing the first/)).not.toBeInTheDocument();
  });

  it('should_disable_the_toolbar_while_loading', async () => {
    server.use(inventoryPending('list'));
    const { container } = renderShop();
    expect(searchBox()).toBeDisabled();
    expect(inStockOnly()).toBeDisabled();
    expect(sortBy()).toBeDisabled();
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_toolbar_disabled_in_the_error_state_so_nothing_shifts', async () => {
    server.use(inventoryError('list', 500));
    const { container } = renderShop();
    expect(
      await screen.findByRole('heading', { level: 2, name: "Products couldn't be loaded" }),
    ).toBeInTheDocument();
    expect(searchBox()).toBeDisabled();
    expect(inStockOnly()).toBeDisabled();
    expect(sortBy()).toBeDisabled();
    await expectNoA11yViolations(container);
  });

  it('should_hide_the_toolbar_for_an_empty_catalog', async () => {
    server.use(...catalogFixture([]));
    renderShop('/?q=key');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No products yet' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('should_label_the_search_field_and_limit_it_to_100_characters', async () => {
    server.use(...inventoryHandlers);
    renderShop();
    await screen.findByText('5 products');
    expect(searchBox()).toHaveAttribute('placeholder', 'Name or SKU');
    expect(searchBox()).toHaveAttribute('maxLength', '100');
    expect(searchBox()).toHaveAttribute('autoComplete', 'off');
  });
});
