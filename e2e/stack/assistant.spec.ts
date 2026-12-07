import {
  catalog,
  newCustomer,
  pickProducts,
  placeOrder,
  readOrder,
  waitForOrderStatus,
  type Customer,
} from '../support/platform';
import { poll, PLATFORM_TIMEOUT_MS } from '../support/poll';
import {
  expect,
  LLM_SKIP_REASON,
  llmEnabled,
  navLink,
  orderRow,
  signInAt,
  test,
  type Page,
} from '../support/stack';

/**
 * The order assistant with the real model (@llm: needs E2E_LLM=true and ANTHROPIC_API_KEY in the
 * stack), including the constitution's critical flow "cancel through the assistant with
 * approval". Model output varies, so the tests assert what the app guarantees (tool chips, an
 * answer, the approval card and its buttons) and never the wording. Retried twice: a model may
 * occasionally not call the expected tool. docs/e2e.md lists the token cost.
 */

test.describe('assistant @llm', () => {
  test.describe.configure({ retries: 2 });
  test.skip(!llmEnabled, LLM_SKIP_REASON);

  const composer = (page: Page) => page.getByRole('textbox', { name: 'Message the assistant' });
  const card = (page: Page) => page.getByRole('region', { name: 'Cancel order' }).last();
  const finishedAnswers = (page: Page) => page.locator('[data-live="assistant"]');

  /** The answer has finished streaming: the composer's button is Send again (Stop meanwhile). */
  const answered = (page: Page) =>
    expect(page.getByRole('button', { name: 'Send' })).toBeVisible({
      timeout: PLATFORM_TIMEOUT_MS,
    });

  /** Sends `text` (the composer empties once it is sent) and waits for the whole answer. */
  async function ask(page: Page, text: string) {
    await composer(page).fill(text);
    await composer(page).press('Enter');
    await expect(composer(page)).toHaveValue('');
    await answered(page);
  }

  async function orderOf(customer: Customer) {
    const [product] = pickProducts(await catalog(), 1);
    if (!product) throw new Error('No orderable product');
    return placeOrder(customer.token, [{ product, quantity: 1 }]);
  }

  test('should_answer_the_last_order_status_with_tool_chips', async ({ page }) => {
    const customer = await newCustomer('Assistant');
    const orderId = await orderOf(customer);
    await waitForOrderStatus(customer.token, orderId, 'CONFIRMED');

    await signInAt(page, '/assistant', customer.credentials);
    await expect(page.getByRole('heading', { level: 1, name: 'Order assistant' })).toBeVisible();
    await page.getByRole('button', { name: 'What is the status of my last order?' }).click();

    // At least one tool chip, then a finished, non-empty answer (its wording is the model's).
    const chips = page.getByRole('list', { name: 'What the assistant did' }).getByRole('listitem');
    await expect(chips.first()).toBeVisible({ timeout: PLATFORM_TIMEOUT_MS });
    await answered(page);
    await expect(finishedAnswers(page)).toHaveText(/\S/);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('should_cancel_only_through_the_card_buttons', async ({ page, services }) => {
    const customer = await newCustomer('Approver');
    // Without Payments the order stays PENDING (stock reserved, payment awaited), so it can be
    // cancelled; the Shop and the assistant keep working. The fixture restarts Payments.
    await services.stop(['payments']);
    const orderId = await orderOf(customer);
    await poll(
      async () => (await readOrder(customer.token, orderId))?.status,
      'the order never reached the read model',
    ).toBe('PENDING');
    const stillPending = async () => {
      expect((await readOrder(customer.token, orderId))?.status).toBe('PENDING');
    };

    await signInAt(page, '/assistant', customer.credentials);
    await ask(page, `Please cancel my pending order ${orderId}.`);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText(orderId);
    await expect(card(page)).toContainText(/Time left \d+:\d\d/);

    // Typed consent is never a decision: the text is held back and nothing changes.
    await composer(page).fill('yes I approve');
    await composer(page).press('Enter');
    await expect(
      page.getByText('Use the buttons on the card to approve or keep the order.'),
    ).toBeVisible();
    await expect(composer(page)).toHaveValue('yes I approve');
    await expect(card(page).getByRole('button', { name: 'Approve cancellation' })).toBeEnabled();
    await stillPending();

    // Keep the order: nothing changes.
    await card(page).getByRole('button', { name: 'Keep the order' }).click();
    await expect(page.getByText('Not approved. Nothing was changed.').last()).toBeVisible();
    await answered(page);
    await stillPending();

    // Ask again and approve: the order is cancelled.
    await ask(page, `Please cancel my pending order ${orderId}.`);
    await expect(card(page).getByRole('button', { name: 'Approve cancellation' })).toBeEnabled();
    await card(page).getByRole('button', { name: 'Approve cancellation' }).click();
    await expect(page.getByText('Order cancelled.', { exact: true })).toBeVisible({
      timeout: PLATFORM_TIMEOUT_MS,
    });

    await navLink(page, 'Orders').click();
    await expect(page).toHaveURL('/orders');
    await expect(orderRow(page, orderId, 'Cancelled')).toBeVisible({
      timeout: PLATFORM_TIMEOUT_MS,
    });
  });
});
