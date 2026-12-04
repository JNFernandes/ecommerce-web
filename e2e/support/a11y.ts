import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** The serious and critical axe violations on the current page, as "rule-id html | html" lines. */
async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} ${v.nodes.map((n) => n.html).join(' | ')}`);
}

/** Fails on any serious or critical axe violation on the current page. */
export async function expectNoSeriousA11yViolations(page: Page) {
  expect(await seriousViolations(page)).toEqual([]);
}

/**
 * Fails on any serious or critical axe violation, naming the route and the rule ids so a sweep
 * failure says where to look (research R14).
 */
export async function expectNoSeriousAxeViolations(page: Page, routeName: string) {
  expect(await seriousViolations(page), `axe violations on ${routeName}`).toEqual([]);
}

/** The page fits its viewport width (no sideways scroll); `where` names the route and width. */
export async function expectNoSidewaysScroll(page: Page, where = 'this page') {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, `sideways scroll on ${where}`).toBeLessThanOrEqual(clientWidth);
}

/**
 * Every visible control is at least 44×44 px (principle VIII). Links inside running text
 * (`p a`, `li > p a`) are exempt: WCAG 2.5.8's inline exception. Visually hidden controls (the
 * `sr-only` skip link, clipped until it takes focus) are not targets; `expectSkipLinkTarget`
 * measures the skip link once it is shown. A checkbox or radio is measured by its label, which
 * is part of its target.
 */
export async function expectTargetsAtLeast44(page: Page, where = 'this page') {
  const small = await page.evaluate(() => {
    const selector = 'a, button, input, select, textarea, [role=tab]';
    const inline = (el: Element) => el.matches('p a, li > p a');
    // A checkbox or radio is pressed through its label too, so its target is the label's box.
    const targetOf = (el: Element): Element =>
      el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')
        ? (el.labels?.[0] ?? el)
        : el;
    return Array.from(document.querySelectorAll(selector))
      .filter((el) => !inline(el))
      .map((el) => ({
        el,
        box: targetOf(el).getBoundingClientRect(),
        style: getComputedStyle(el),
      }))
      .filter(
        ({ box, style }) =>
          box.width > 0 &&
          box.height > 0 &&
          style.visibility !== 'hidden' &&
          style.display !== 'none' &&
          style.clipPath !== 'inset(50%)',
      )
      .filter(({ box }) => box.width < 44 || box.height < 44)
      .map(
        ({ el, box }) =>
          `${el.outerHTML.slice(0, 120)} (${String(Math.round(box.width))}×${String(Math.round(box.height))})`,
      );
  });
  expect(small, `controls smaller than 44×44 px on ${where}`).toEqual([]);
}

/** The skip link, once focused and shown, is a 44×44 px target too. */
export async function expectSkipLinkTarget(page: Page) {
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  const box = await skip.boundingBox();
  expect(box?.width ?? 0, 'skip link width').toBeGreaterThanOrEqual(44);
  expect(box?.height ?? 0, 'skip link height').toBeGreaterThanOrEqual(44);
}

/**
 * Nothing is animating (checked with reduced motion on). Animations that have already finished
 * (the 0.01 ms the reduced-motion rule in styles.css leaves them) are not counted.
 */
export async function expectNoAnimations(page: Page) {
  const running = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running')
      .map((a) => {
        const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
        const what =
          a instanceof CSSAnimation
            ? `animation ${a.animationName}`
            : a instanceof CSSTransition
              ? `transition ${a.transitionProperty}`
              : a.constructor.name;
        return `${what} on ${target ? target.outerHTML.slice(0, 100) : 'nothing'}`;
      }),
  );
  expect(running, 'animations running with reduced motion').toEqual([]);
}

/** The document title is exactly `title` (e.g. "Orders | Parcel"). */
export async function expectTitle(page: Page, title: string) {
  await expect(page).toHaveTitle(title);
}
