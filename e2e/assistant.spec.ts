import { expect, test, type Page } from '@playwright/test';
import { expectNoSeriousA11yViolations, expectNoSidewaysScroll } from './support/a11y';
import {
  ASSISTANT_REQUEST_ID,
  mockAssistant,
  ORIGINAL_TEXT,
  REPLACEMENT_TEXT,
  type AssistantMockOptions,
} from './support/assistant';
import { mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { mockOrderReads, ORDER_IDS } from './support/orders';

/**
 * US-06 Assistant with human approval (specs/006-assistant-approval/quickstart.md,
 * "End-to-end"), including the constitution's critical flow "cancel through the assistant with
 * approval". The network is mocked with `page.route`; every text and id is fake.
 */

const QUESTION = 'Fake question about my last order';
const composer = (page: Page) => page.getByRole('textbox', { name: 'Message the assistant' });
const card = (page: Page) => page.getByRole('region', { name: 'Cancel order' });
/** The conversation list (the status region repeats finished answers for screen readers). */
const conversation = (page: Page) => page.locator('main ol').first();

/** Ten minutes after `from`, as the service sets an approval's expiry. */
const tenMinutesAfter = (from = Date.now()) => new Date(from + 10 * 60_000).toISOString();

async function openAssistant(page: Page, options: AssistantMockOptions = {}) {
  await mockIdentity(page);
  await mockInventory(page);
  const orders = await mockOrderReads(page, { autoConfirm: false });
  const chat = await mockAssistant(page, {
    ...options,
    onCancelled: () => {
      orders.cancel(ORDER_IDS.pending);
    },
  });
  await page.goto('/assistant');
  await expect(page).toHaveURL(`/sign-in?returnTo=${encodeURIComponent('/assistant')}`);
  await signInWithForm(page);
  await expect(page).toHaveURL('/assistant');
  await expect(page.getByRole('heading', { level: 1, name: 'Order assistant' })).toBeVisible();
  return chat;
}

async function ask(page: Page, text = QUESTION) {
  await composer(page).fill(text);
  await composer(page).press('Enter');
}

async function askForCard(page: Page, expiresAt = tenMinutesAfter()) {
  const chat = await openAssistant(page, { replies: [{ kind: 'approval', expiresAt }] });
  await ask(page, 'Cancel my pending order');
  await expect(card(page)).toBeVisible();
  await expect(composer(page)).toBeFocused();
  return chat;
}

test('should_ask_and_stream_a_grounded_answer_with_a_plain_chip', async ({ page }) => {
  await openAssistant(page);
  await expect(page.getByText('Ask about your orders, products or notifications.')).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('button', { name: 'What is the status of my last order?' }).click();
  await expect(page.getByRole('list', { name: 'What the assistant did' })).toHaveText(
    'Looked up your orders',
  );
  await expect(conversation(page).getByText('Fake answer: your last order is')).toBeVisible();
  await expect(page.locator('strong', { hasText: 'pending' })).toBeVisible();
  await expect(page.getByText('list_my_orders')).toHaveCount(0);
  await expect(page.locator('[data-live="assistant"]')).toHaveText(
    'Fake answer: your last order is **pending**.',
  );
  await expect(composer(page)).toBeFocused();
  await expectNoSeriousA11yViolations(page);
});

test('should_cancel_through_the_assistant_with_approval_and_show_it_on_orders', async ({
  page,
}) => {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  const chat = await askForCard(page);
  await expect(card(page)).toContainText(ORDER_IDS.pending);
  await expect(card(page)).toContainText('Pending');
  await expect(card(page)).toContainText(/Time left \d+:\d\d/);
  await expect(card(page)).not.toContainText('EUR');
  await expectNoSeriousA11yViolations(page);

  await page.getByRole('button', { name: 'Approve cancellation' }).click();
  const outcome = page.getByText('Order cancelled.', { exact: true });
  await expect(outcome).toBeVisible();
  await expect(outcome).toBeFocused();
  await expect(conversation(page).getByText('Fake follow-up answer.')).toBeVisible();
  await expect(outcome).toBeFocused();
  await expect(page.getByRole('button', { name: 'Approve cancellation' })).toBeDisabled();

  const decisions = chat.decisions();
  expect(decisions).toHaveLength(1);
  expect(decisions[0]?.body).toBe('{"decision":"approve"}');
  expect(urls.some((url) => url.includes('fake-access-token'))).toBe(false);
  expect(urls.some((url) => /token/i.test(new URL(url).search))).toBe(false);

  // SC-003: Orders shows the cancellation without a reload.
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Orders' })
    .click();
  await expect(page).toHaveURL('/orders');
  await expect(
    page.getByRole('tabpanel').getByRole('link', { name: /^Order AAAAAAAA, Cancelled,/ }),
  ).toBeVisible();
});

test('should_keep_the_order_with_a_neutral_outcome_using_only_the_keyboard', async ({ page }) => {
  const chat = await askForCard(page);
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Keep the order' })).toBeFocused();
  await page.keyboard.press('Enter');
  const outcome = page.getByText('Not approved. Nothing was changed.');
  await expect(outcome).toBeVisible();
  await expect(outcome).toBeFocused();
  expect(chat.decisions()[0]?.body).toBe('{"decision":"reject"}');
  await expectNoSeriousA11yViolations(page);
});

test('should_approve_using_only_the_keyboard', async ({ page }) => {
  await askForCard(page);
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Approve cancellation' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Order cancelled.', { exact: true })).toBeFocused();
});

test('should_never_send_a_typed_yes', async ({ page }) => {
  const chat = await askForCard(page);
  const before = chat.messageRequests().length;
  await ask(page, 'yes');
  await expect(
    page.getByText('Use the buttons on the card to approve or keep the order.'),
  ).toBeVisible();
  await expect(composer(page)).toHaveValue('yes');
  expect(chat.messageRequests()).toHaveLength(before);
  expect(chat.decisions()).toHaveLength(0);
});

test('should_close_the_card_when_it_expires', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-03T10:00:00.000Z') });
  const chat = await askForCard(page, '2026-12-03T10:10:00.000Z');
  await expect(card(page)).toContainText(/Time left (10:00|9:5\d)/);
  await page.clock.fastForward('10:01');
  await expect(page.getByText('Not approved. Nothing was changed.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve cancellation' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Keep the order' })).toBeDisabled();
  expect(chat.decisions()).toHaveLength(0);
});

test('should_say_the_usage_limit_was_reached_in_plain_words', async ({ page }) => {
  await openAssistant(page, { replies: [{ kind: 'budgetExceeded' }] });
  await ask(page);
  await expect(page.getByRole('alert')).toContainText(
    'The assistant has reached its usage limit for now. Please try again later. Orders, products and notifications still work.',
  );
  await expect(page.getByText(`Reference ${ASSISTANT_REQUEST_ID}`)).toBeVisible();
  await expect(page.getByText('BUDGET_EXCEEDED')).toHaveCount(0);
  await expect(page.getByText('Fake service message.')).toHaveCount(0);
  await expectNoSeriousA11yViolations(page);
});

test('should_leave_no_trace_of_a_replaced_answer', async ({ page }) => {
  await openAssistant(page, { replies: [{ kind: 'replaced' }] });
  await ask(page);
  await expect(conversation(page).getByText(REPLACEMENT_TEXT)).toBeVisible();
  await expect(
    conversation(page).getByText('This answer was replaced because it could not be verified.'),
  ).toBeVisible();
  expect(await page.locator('body').textContent()).not.toContain(ORIGINAL_TEXT);
  const tree = await page.locator('main').ariaSnapshot();
  expect(tree).not.toContain(ORIGINAL_TEXT);
  await expectNoSeriousA11yViolations(page);
});

test('should_stop_an_answer_with_the_keyboard', async ({ page }) => {
  const chat = await openAssistant(page, { replies: [{ kind: 'hang' }] });
  await ask(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Stop' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
  await expect(composer(page)).toBeFocused();
  await expect(composer(page)).toHaveValue(QUESTION);
  expect(chat.messageRequests()).toHaveLength(1);
});

test('should_fit_360_px_without_sideways_scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await askForCard(page);
  await expectNoSidewaysScroll(page);
  await expectNoSeriousA11yViolations(page);
});

test('should_keep_message_text_out_of_browser_storage', async ({ page }) => {
  await askForCard(page);
  await ask(page, QUESTION);
  await page.getByRole('button', { name: 'Keep the order' }).click();
  await expect(page.getByText('Not approved. Nothing was changed.')).toBeVisible();
  const stored = await page.evaluate(async () => {
    const dump = (storage: Storage) =>
      Array.from({ length: storage.length }, (_, i) => {
        const key = storage.key(i) ?? '';
        return `${key}=${storage.getItem(key) ?? ''}`;
      }).join('\n');
    const databases = 'databases' in indexedDB ? await indexedDB.databases() : [];
    return {
      local: dump(localStorage),
      session: dump(sessionStorage),
      databases: databases.map((db) => db.name ?? '').join(','),
    };
  });
  for (const text of [QUESTION, 'Cancel my pending order', 'Fake follow-up answer.']) {
    expect(stored.local).not.toContain(text);
    expect(stored.session).not.toContain(text);
  }
  expect(stored.databases).toBe('');
});
