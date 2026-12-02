/** Polling bands while an order is `PENDING` (research R10, constitution IV, ADR 0005). */
const FAST_ATTEMPTS = 10;
const FAST_DELAY_MS = 3_000;
const BACKOFF_DELAYS_MS = [6_000, 12_000] as const;
const MAX_DELAY_MS = 15_000;

/**
 * How long to wait before poll number `attempt` (0-based): every 3 s for the first ten attempts,
 * then 6 s, then 12 s, then every 15 s. A negative or non-whole attempt counts as the first.
 */
export function pendingPollDelay(attempt: number): number {
  const n = Number.isInteger(attempt) && attempt > 0 ? attempt : 0;
  if (n < FAST_ATTEMPTS) return FAST_DELAY_MS;
  return BACKOFF_DELAYS_MS[n - FAST_ATTEMPTS] ?? MAX_DELAY_MS;
}
