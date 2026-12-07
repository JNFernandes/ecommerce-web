import {
  catalog,
  newCredentials,
  pickProducts,
  productById,
  register,
  type Product,
} from '../support/platform';
import { PLATFORM_TIMEOUT_MS } from '../support/poll';
import {
  expect,
  navLink,
  orderRow,
  placeOrderInCart,
  signInAt,
  test,
  type Page,
} from '../support/stack';

/**
 * Browse, add to cart, place an order and watch it confirm (the constitution's critical flows
 * "browse and add to cart" and "place an order and watch its status change") on the real
 * platform: Inventory, Orders, Payments and the read model, end to end. The catalog is read first,
 * so prices and stock are never hard-coded; SKU-005 is the seeded sold-out product.
 */

const SOLD_OUT_ID = 'SKU-005';

/** As the app formats money (`Intl.NumberFormat` in the browser's locale, en-US here). */
const money = (amount: number, currency: string) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);

const card = (page: Page, product: Product) =>
  page.getByRole('listitem').filter({ hasText: `SKU ${product.id}` });
const summary = (page: Page) => page.getByRole('region', { name: 'Order summary' });
const line = (page: Page, product: Product) => page.getByRole('article', { name: product.name });

test('should_browse_order_and_watch_the_order_confirm_without_reload', async ({ page }) => {
  const products = await catalog();
  const soldOut = productById(products, SOLD_OUT_ID);
  expect(soldOut.availableQuantity, `${SOLD_OUT_ID} is seeded sold out`).toBe(0);
  const [first, second] = pickProducts(products, 2, 2);
  if (!first?.price || !second?.price) throw new Error('No orderable products');

  const user = newCredentials('Shopper');
  await register(user);
  await signInAt(page, '/', user);

  // Browse: the whole catalog, then a search.
  await expect(page.getByRole('heading', { level: 1, name: 'Shop' })).toBeVisible();
  await expect(page.getByText(`${String(products.length)} products`)).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search products' });
  await search.fill(first.name);
  await expect(page).toHaveURL(new RegExp(`[?&]q=`));
  await expect(page.getByRole('heading', { level: 2, name: first.name })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: soldOut.name })).toHaveCount(0);
  await search.fill('');

  // The sold-out product: badge word and a disabled button.
  await expect(card(page, soldOut).getByText('Sold out', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `Add ${soldOut.name} to cart` })).toBeDisabled();

  // Two items, then two of the first.
  await page.getByRole('button', { name: `Add ${first.name} to cart` }).click();
  await page.getByRole('button', { name: `Add ${second.name} to cart` }).click();
  await page.getByRole('link', { name: 'Cart, 2 items' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your cart' })).toBeVisible();
  await line(page, first)
    .getByRole('button', { name: `Increase quantity of ${first.name}` })
    .click();
  await expect(
    line(page, first).getByRole('spinbutton', { name: `Quantity of ${first.name}` }),
  ).toHaveValue('2');
  await expect(summary(page).getByText(`2 × ${first.name}`)).toBeVisible();
  await expect(summary(page).getByText(`1 × ${second.name}`)).toBeVisible();
  if (first.price.currency === second.price.currency) {
    const estimate = 2 * first.price.amount + second.price.amount;
    await expect(summary(page).getByText(money(estimate, first.price.currency))).toBeVisible();
  }

  // Place it: the placed screen follows the new order.
  const orderId = await placeOrderInCart(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Order placed' })).toBeVisible();
  // PENDING is what Orders answers at once; the confirmation needs Payments and Inventory, which
  // can be quicker than the first read, so either word is the order's real state here (the
  // pending-and-cancel spec holds an order PENDING by stopping them).
  await expect(page.getByText(/^(Pending|Confirmed)$/)).toBeVisible();

  // Orders lists it and follows it to CONFIRMED without a reload.
  await navLink(page, 'Orders').click();
  await expect(page).toHaveURL('/orders');
  await expect(orderRow(page, orderId)).toBeVisible();
  await expect(orderRow(page, orderId, 'Confirmed')).toBeVisible({ timeout: PLATFORM_TIMEOUT_MS });
});
