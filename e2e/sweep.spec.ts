import { expect, test, type Page } from './support/test';
import {
  expectNoAnimations,
  expectNoSeriousAxeViolations,
  expectNoSidewaysScroll,
  expectSkipLinkTarget,
  expectTargetsAtLeast44,
  expectTitle,
} from './support/a11y';
import { ADMIN, CUSTOMER, mockIdentity, signInWithForm } from './support/identity';
import { SWEEP_ROUTES, type SweepRoute } from './support/routes';

/**
 * The accessibility, layout and title sweep of every route in its main state (US-08 US5 and US6,
 * research R14). Signed-in routes are reached through the mocked sign-in form; every service is
 * mocked, and an unmocked `/api` request fails the test.
 */

/** `/demo` exists only in the demo-mode build, served on its own port (playwright.config.ts). */
const DEMO_ORIGIN = 'http://localhost:4174';

const slug = (name: string) => name.replaceAll(/[^a-z0-9]+/gi, '_');

/** Opens the route as its user and waits for its main state. */
async function open(page: Page, route: SweepRoute) {
  const path = route.project === 'demo' ? `${DEMO_ORIGIN}${route.path}` : route.path;
  if (route.as !== 'guest') {
    await mockIdentity(page, { profile: route.as === 'admin' ? ADMIN : CUSTOMER });
  }
  await route.mocks(page);
  await page.goto(path);
  if (route.as !== 'guest') {
    await signInWithForm(page, route.as === 'admin' ? ADMIN.email : CUSTOMER.email);
    await expect(page).toHaveURL(path);
  }
  await expect(route.ready(page)).toBeVisible();
}

test.describe('every route', () => {
  for (const route of SWEEP_ROUTES) {
    test(`should_pass_the_sweep_on_${slug(route.name)}`, async ({ page }) => {
      // Reduced motion from the first paint: nothing may animate once the page has settled.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page, route);
      await expectNoAnimations(page);

      await expectTitle(page, route.title);
      const heading = page.locator('h1');
      await expect(heading, `one h1 on ${route.name}`).toHaveCount(1);
      await expect(heading).toHaveAttribute('tabindex', '-1');

      for (const width of [1280, 768, 360]) {
        await page.setViewportSize({ width, height: 800 });
        await expectNoSidewaysScroll(page, `${route.name} at ${String(width)} px`);
        if (width !== 768) {
          await expectNoSeriousAxeViolations(page, `${route.name} at ${String(width)} px`);
        }
      }
      // At 360 px, the narrowest supported width, every control is still a 44 px target.
      await expectTargetsAtLeast44(page, route.name);
      await expectSkipLinkTarget(page);
    });
  }

  test('should_animate_the_pending_dot_when_motion_is_allowed', async ({ page }) => {
    // Proves the reduced-motion check above is not vacuous: the same pending order animates
    // when the person has not asked for reduced motion.
    const placed = SWEEP_ROUTES.find((route) => route.name === 'order placed');
    if (!placed) throw new Error('The sweep has no "order placed" route');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await open(page, placed);
    expect(await page.evaluate(() => document.getAnimations().length)).toBeGreaterThan(0);
  });

  test('should_give_every_route_its_own_title', () => {
    const titles = SWEEP_ROUTES.map((route) => route.title);
    expect(new Set(titles).size).toBe(titles.length);
  });
});
