import { expect, test, type Page } from './support/test';
import { expectNoSeriousA11yViolations } from './support/a11y';

/**
 * US-08 US1: the demo guide on a demo-mode build (project `demo`, port 4174). The guide is
 * static; only the links it opens need mocks.
 */

const STEPS = [
  ['1. Sign in', 'Open sign-in', '/sign-in'],
  ['2. Browse the shop', 'Open the shop', '/'],
  ['3. Add a product to your cart', 'Open the shop', '/'],
  ['4. Place the order', 'Open your cart', '/cart'],
  ['5. Watch the order confirm', 'Open your orders', '/orders'],
  ['6. Ask the assistant a question', 'Open the assistant', '/assistant'],
  ['7. Request a cancellation and approve it', 'Open the assistant', '/assistant'],
  ['8. Open the AI usage as an administrator', 'Open AI usage', '/admin/ai-usage'],
] as const;

const FAILED = "Couldn't copy. Select the prompt and copy it by hand.";

const steps = (page: Page) => page.getByRole('list', { name: 'Steps' }).getByRole('listitem');

async function openGuide(page: Page) {
  await page.goto('/demo');
  await expect(page.getByRole('heading', { level: 1, name: 'Demo guide' })).toBeVisible();
  await expect(page).toHaveTitle('Demo guide | Parcel');
}

test('should_list_the_eight_steps_in_order_with_their_links', async ({ page }) => {
  await openGuide(page);
  await expect(steps(page)).toHaveCount(8);
  for (const [index, [heading, link, href]] of STEPS.entries()) {
    const step = steps(page).nth(index);
    await expect(step.getByRole('heading', { level: 2 })).toHaveText(heading);
    await expect(step.getByRole('link', { name: link })).toHaveAttribute('href', href);
  }
  await expectNoSeriousA11yViolations(page);
});

test('should_copy_the_exact_prompt_when_the_clipboard_is_allowed', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openGuide(page);
  const step = steps(page).nth(5);
  await step.getByRole('button', { name: 'Copy prompt' }).click();
  await expect(step.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect(step.getByRole('status')).toHaveText('Prompt copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'What is the status of my last order?',
  );
});

test('should_explain_how_to_copy_by_hand_when_the_clipboard_is_refused', async ({ page }) => {
  // Stands in for a refused permission or an insecure context: every write is rejected.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => Promise.reject(new DOMException('Write refused', 'NotAllowedError')),
      },
    });
  });
  await openGuide(page);
  const step = steps(page).nth(6);
  await step.getByRole('button', { name: 'Copy prompt' }).click();
  await expect(step.getByText(FAILED)).toBeVisible();
  await expect(step.getByRole('button', { name: 'Copy prompt' })).toBeVisible();
  // The prompt can still be selected and copied by hand.
  const prompt = step.locator('q');
  await expect(prompt).toHaveText('Cancel my pending order');
  expect(await prompt.evaluate((el) => getComputedStyle(el).userSelect)).not.toBe('none');
});

test('should_open_an_empty_sign_in_form_from_the_guide', async ({ page }) => {
  await openGuide(page);
  await steps(page).nth(0).getByRole('link', { name: 'Open sign-in' }).click();
  await expect(page).toHaveURL('/sign-in');
  await expect(page.getByLabel('Email')).toHaveValue('');
  await expect(page.getByLabel('Password')).toHaveValue('');
});

test('should_never_show_a_password_on_the_guide', async ({ page }) => {
  await openGuide(page);
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/fake password|Passw0rd|a-long-password|password\s*[:=]/i);
  await expect(page.getByText('alice@example.com', { exact: false })).toBeVisible();
});
