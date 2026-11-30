import { axe } from 'vitest-axe';
import { expect } from 'vitest';

/** Fails the test when axe-core reports any accessibility violation inside `container`. */
export async function expectNoA11yViolations(container: Element): Promise<void> {
  const results = await axe(container);
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}
