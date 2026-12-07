import { expect } from '@playwright/test';

/**
 * Polling for the real stack (constitution XII: no fixed sleeps). Every wait on an asynchronous
 * outcome (an order confirming, a notification arriving, a service coming back) goes through
 * these, so the timeouts and intervals are the same everywhere.
 */

/** How long an asynchronous platform outcome may take (Kafka round trips, a service restart). */
export const PLATFORM_TIMEOUT_MS = 60_000;

/** Quick at first, then every 2 s: an outcome usually lands within seconds. */
export const POLL_INTERVALS_MS = [250, 500, 1_000, 2_000];

/**
 * `expect.poll` with the platform timeout and intervals: `await poll(() => status()).toBe('X')`.
 * `message` names what is awaited, so a timeout says what never happened.
 */
export function poll<T>(
  read: () => T | Promise<T>,
  message: string,
  timeout = PLATFORM_TIMEOUT_MS,
) {
  return expect.poll(read, { message, timeout, intervals: POLL_INTERVALS_MS });
}

/**
 * Retries `attempt` until it passes (`expect(...).toPass`) with the platform intervals. For
 * multi-step checks, such as signing in again after a rate limit.
 */
export async function retryUntilPasses(
  attempt: () => Promise<void>,
  message: string,
  timeout = PLATFORM_TIMEOUT_MS,
) {
  await expect(attempt, message).toPass({ timeout, intervals: POLL_INTERVALS_MS });
}
