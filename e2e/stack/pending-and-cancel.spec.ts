import {
  cancelOrder,
  catalog,
  newCustomer,
  notifications,
  pickProducts,
  placeOrder,
  readOrder,
  type Product,
} from '../support/platform';
import { poll, PLATFORM_TIMEOUT_MS } from '../support/poll';
import { expect, orderRow, shortId, signInAt, test, type Page } from '../support/stack';

/**
 * What a customer sees while the platform cannot decide an order: Payments and Inventory are
 * stopped with docker compose (needs E2E_COMPOSE_DIR), so an order stays PENDING until they are
 * back. The `services` fixture starts them again even when a test fails.
 */

const DECIDERS = ['payments', 'inventory'] as const;

/** The order detail's heading row, where the status word and "Updating" show. */
const headingRow = (page: Page, orderId: string) => {
  const heading = page.getByRole('heading', { level: 1, name: `Order ${shortId(orderId)}` });
  return page.locator('div').filter({ has: heading }).last();
};

/** The cheapest product in stock, read while Inventory is up. */
async function anOrderableProduct(): Promise<Product> {
  const [product] = pickProducts(await catalog(), 1);
  if (!product) throw new Error('No orderable product');
  return product;
}

/**
 * Places an order through the API and waits until Notifications has recorded ORDER_RECEIVED:
 * the placement has gone through Kafka, so from then on PENDING means "undecided", not "not yet
 * projected". The product is read from the catalog before Inventory is stopped.
 */
async function placeAndWaitUntilReceived(token: string, product: Product) {
  const orderId = await placeOrder(token, [{ product, quantity: 1 }]);
  await poll(
    async () =>
      (await notifications(token, orderId)).items.some((item) => item.type === 'ORDER_RECEIVED'),
    'the ORDER_RECEIVED notification never arrived',
  ).toBe(true);
  return orderId;
}

test('should_keep_an_order_pending_while_payments_and_inventory_are_down_then_confirm_it', async ({
  page,
  services,
}) => {
  const customer = await newCustomer('Pending');
  const product = await anOrderableProduct();
  await services.stop(DECIDERS);
  const orderId = await placeAndWaitUntilReceived(customer.token, product);

  await signInAt(page, `/orders/${orderId}`, customer.credentials);
  await expect(headingRow(page, orderId)).toContainText('Pending');
  await expect(headingRow(page, orderId)).toContainText('Updating');
  expect((await readOrder(customer.token, orderId))?.status).toBe('PENDING');

  // Back up: the order is decided and the open page shows it without a reload. A restarted
  // Payments rejoins its Kafka group first, so this allows a little more than one platform wait.
  await services.start(DECIDERS);
  await expect(headingRow(page, orderId)).toContainText('Confirmed', {
    timeout: PLATFORM_TIMEOUT_MS + 30_000,
  });
  await expect(headingRow(page, orderId)).not.toContainText('Updating');
});

test('should_show_a_cancelled_order_with_its_explanation_or_the_neutral_text', async ({
  page,
  services,
}, testInfo) => {
  const customer = await newCustomer('Cancel');
  const product = await anOrderableProduct();
  await services.stop(DECIDERS);
  const orderId = await placeAndWaitUntilReceived(customer.token, product);

  // Still undecided, so the customer may cancel it (POST /orders/{id}/cancel).
  await cancelOrder(customer.token, orderId);
  await poll(
    async () => (await readOrder(customer.token, orderId))?.status,
    'the read model never showed the cancellation',
  ).toBe('CANCELLED');

  await signInAt(page, '/orders', customer.credentials);
  await expect(orderRow(page, orderId, 'Cancelled')).toBeVisible();
  await orderRow(page, orderId).click();
  await expect(page).toHaveURL(`/orders/${orderId}`);
  await expect(headingRow(page, orderId)).toContainText('Cancelled');
  const outcome = page.getByRole('heading', { level: 2, name: 'Outcome' }).locator('..');
  await expect(outcome).toContainText('This order was cancelled');

  // Soft: an explanation needs the AI worker (and its LLM) and is not promised for every
  // cancellation. It is checked only if it shows within 90 s; otherwise the neutral text above
  // stands and the test notes it.
  const explanation = outcome.getByText('Written by the assistant from the order events');
  const explained = await explanation
    .waitFor({ timeout: 90_000 })
    .then(() => true)
    .catch(() => false);
  if (explained) {
    await expect(outcome).not.toHaveText('This order was cancelled');
  } else {
    testInfo.annotations.push({
      type: 'soft',
      description: 'No assistant explanation within 90 s; the neutral cancelled text was shown.',
    });
  }
});
