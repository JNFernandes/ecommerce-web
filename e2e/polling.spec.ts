import { expect, test, type Page } from './support/test';
import { mockIdentity, signInWithForm } from './support/identity';
import { mockInventory } from './support/inventory';
import { mockOrderReads, ORDER_IDS } from './support/orders';
import { pendingPollDelay } from '../src/shared/lib/polling';

/**
 * US-08 US7 (research R18, FR-062): a pending order's detail is re-read on the documented schedule
 * of `src/shared/lib/polling.ts` and nothing else. `page.clock` drives 60 s of fake time; the
 * orders GraphQL `OrderDetail` reads are counted from the network.
 */

const WINDOW_MS = 60_000;
const STEP_MS = 1_000;

/** Reads the schedule allows within `windowMs` after the first answer. */
function scheduledPolls(windowMs: number): number {
  let elapsed = 0;
  let polls = 0;
  for (;;) {
    elapsed += pendingPollDelay(polls);
    if (elapsed > windowMs) return polls;
    polls += 1;
  }
}

/** Counts `OrderDetail` reads of `orderId`, and the most that were ever in flight together. */
function watchDetailReads(page: Page, orderId: string) {
  const counts = { sent: 0, inFlight: 0, maxInFlight: 0 };
  const isDetail = (request: { url: () => string; postData: () => string | null }) => {
    if (!request.url().endsWith('/api/graphql')) return false;
    const body = request.postData() ?? '';
    return body.includes('OrderDetail') && body.includes(orderId);
  };
  page.on('request', (request) => {
    if (!isDetail(request)) return;
    counts.sent += 1;
    counts.inFlight += 1;
    counts.maxInFlight = Math.max(counts.maxInFlight, counts.inFlight);
  });
  const settle = (request: { url: () => string; postData: () => string | null }) => {
    if (isDetail(request)) counts.inFlight -= 1;
  };
  page.on('requestfinished', settle);
  page.on('requestfailed', settle);
  return counts;
}

test('should_poll_a_pending_order_on_the_documented_schedule_only', async ({ page }) => {
  await page.clock.install();
  await mockIdentity(page);
  await mockInventory(page);
  await mockOrderReads(page, { autoConfirm: false });
  const reads = watchDetailReads(page, ORDER_IDS.pending);

  await page.goto(`/orders/${ORDER_IDS.pending}`);
  await signInWithForm(page);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Order');
  await expect(page.getByText('Pending', { exact: true }).first()).toBeVisible();
  await expect.poll(() => reads.inFlight).toBe(0);
  const first = reads.sent;

  for (let elapsed = STEP_MS; elapsed <= WINDOW_MS; elapsed += STEP_MS) {
    await page.clock.runFor(STEP_MS);
    // Focus and visibility events while polling must not add reads (R18).
    if (elapsed % 10_000 === 5_000) {
      await page.evaluate(() => {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }
    await expect.poll(() => reads.inFlight).toBe(0);
  }

  const polls = reads.sent - first;
  const expected = scheduledPolls(WINDOW_MS);
  expect(polls, `reads in ${String(WINDOW_MS / 1000)} s`).toBeGreaterThanOrEqual(expected - 1);
  expect(polls, `reads in ${String(WINDOW_MS / 1000)} s`).toBeLessThanOrEqual(expected + 1);
  expect(reads.maxInFlight, 'reads of the same order in flight together').toBe(1);
});
