import { catalog } from '../support/platform';
import { expect, test } from '../support/stack';

/**
 * A real outage: Inventory is stopped with docker compose (needs E2E_COMPOSE_DIR), so the gateway
 * answers the catalog with a 5xx. The Shop shows its error state with a way to try again, and
 * recovers in place once Inventory is back. The `services` fixture restarts Inventory even when
 * the test fails.
 */

test('should_show_the_shop_error_while_inventory_is_down_and_recover_on_try_again', async ({
  page,
  services,
}) => {
  const products = await catalog();
  await page.goto('/');
  await expect(page.getByText(`${String(products.length)} products`)).toBeVisible();

  await services.stop(['inventory']);
  await page.reload();
  const error = page.getByRole('heading', { level: 2, name: "Products couldn't be loaded" });
  await expect(error).toBeVisible();
  const tryAgain = page.getByRole('button', { name: 'Try again' });
  await expect(tryAgain).toBeVisible();

  // Back up (the fixture waits until the catalog answers through the gateway): one press loads it.
  await services.start(['inventory']);
  await tryAgain.click();
  await expect(page.getByText(`${String(products.length)} products`)).toBeVisible();
  await expect(error).toHaveCount(0);
});
