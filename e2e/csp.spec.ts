import { expect, test } from './support/test';
import { mockAssistant } from './support/assistant';
import { mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';

/**
 * The delivered Content-Security-Policy (security-headers.config.ts, served by `vite preview` here
 * and by the image's nginx in production) must not be violated, even by a probe that fails safely:
 * the browser reports every violation, and a noisy policy hides a real injection.
 */
test('should_load_the_signed_in_app_without_any_content_security_policy_violation', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const violations: string[] = [];
    Object.defineProperty(window, '__cspViolations', { value: violations });
    document.addEventListener('securitypolicyviolation', (event) => {
      violations.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });
  await mockIdentity(page);
  await mockInventory(page);
  await mockAssistant(page);

  await page.goto('/sign-in');
  await signInWithForm(page);
  await expect(page.getByText('5 products')).toBeVisible();
  await page.getByRole('link', { name: 'Ask assistant' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Order assistant' })).toBeVisible();

  const fontsLoaded = await page.evaluate(() =>
    [...document.fonts].some((font) => font.status === 'loaded'),
  );
  expect(fontsLoaded, 'the self-hosted font loads under font-src').toBe(true);
  const violations = await page.evaluate(
    () => (window as unknown as { __cspViolations: string[] }).__cspViolations,
  );
  expect(violations).toEqual([]);
});
