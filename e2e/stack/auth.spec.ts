import { newCredentials, register } from '../support/platform';
import { retryUntilPasses } from '../support/poll';
import {
  clearSecrets,
  expect,
  fillPrivately,
  signInAt,
  submitSignIn,
  test,
} from '../support/stack';

/**
 * Sign in against the real Identity service (the constitution's "sign in" critical flow): a fresh
 * account per test, created in the UI or through the documented API.
 */

const WRONG_DETAILS = "That email and password don't match. Check them and try again.";
const accountMenu = (name: string) => new RegExp(`^Account menu for ${name}`);

test('should_register_sign_out_and_sign_in_again', async ({ page }) => {
  const user = newCredentials('Register');

  await page.goto('/register');
  await expect(page.getByRole('heading', { level: 1, name: 'Create an account' })).toBeVisible();
  // A rate-limited attempt keeps the form (with its message); it is sent again.
  const password = page.getByLabel('Password');
  try {
    await retryUntilPasses(async () => {
      await page.getByLabel('Name').fill(user.name);
      await page.getByLabel('Email').fill(user.email);
      await fillPrivately(password, user.password);
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page).not.toHaveURL(/\/register/, { timeout: 10_000 });
    }, 'registration kept being refused');
  } finally {
    await clearSecrets(password);
  }
  const menu = page.getByRole('button', { name: accountMenu(user.name) });
  await expect(menu).toBeVisible();

  await menu.click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByText("You're signed out")).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

  await page.getByRole('link', { name: 'Sign in' }).click();
  await submitSignIn(page, user);
  await expect(page.getByRole('button', { name: accountMenu(user.name) })).toBeVisible();
});

test('should_refuse_a_wrong_password_with_a_plain_message', async ({ page }) => {
  const user = newCredentials('Wrong password');
  await register(user);

  await page.goto('/sign-in');
  const password = page.getByLabel('Password');
  try {
    await retryUntilPasses(async () => {
      await page.getByLabel('Email').fill(user.email);
      await fillPrivately(password, `${user.password}-wrong`);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByText(WRONG_DETAILS)).toBeVisible({ timeout: 10_000 });
    }, 'the wrong-password message never showed');
  } finally {
    await clearSecrets(password);
  }
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole('button', { name: /^Account menu/ })).toHaveCount(0);
});

test('should_return_to_a_protected_route_after_sign_in_and_sign_out_on_reload', async ({
  page,
}) => {
  const user = newCredentials('Return');
  await register(user);

  await page.goto('/orders');
  await expect(page).toHaveURL('/sign-in?returnTo=%2Forders');
  await submitSignIn(page, user);
  await expect(page).toHaveURL('/orders');
  await expect(page.getByRole('heading', { level: 1, name: 'Your orders' })).toBeVisible();

  // The session lives in memory only: a reload ends it and asks to sign in again.
  await page.reload();
  await expect(page).toHaveURL('/sign-in?returnTo=%2Forders');
  await signInAt(page, '/orders', user);
  await expect(page.getByRole('heading', { level: 1, name: 'Your orders' })).toBeVisible();
});
