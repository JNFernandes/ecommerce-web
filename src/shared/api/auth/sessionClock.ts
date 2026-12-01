import { logger } from '@/shared/lib/logger';
import {
  getCredentialsClock,
  getEpoch,
  getRefreshToken,
  onSessionEnd,
  replaceCredentials,
  type Credentials,
} from '@/shared/store/session';
import { ApiError } from '../errors';
import { refresh, type TokenResponse } from '../services/identity';
import { endSession, handleUnauthorized } from '../unauthorized';

/** Renew this long before expiry, or halfway through for short-lived tokens (research R5). */
const RENEW_LEAD_MS = 60_000;

/** `setTimeout` delays above this overflow and fire at once. */
const MAX_DELAY_MS = 2_147_483_647;

/**
 * Credentials for a token response received at `receivedAt` (client clock, so server clock skew
 * does not matter; the token is never decoded): `expiresAt = receivedAt + expiresIn × 1000`,
 * renewed `min(60 s, half the lifetime)` before it.
 */
export function credentialsFrom(tokens: TokenResponse, receivedAt: number): Credentials {
  const lifetimeMs = tokens.expiresIn * 1_000;
  const expiresAt = receivedAt + lifetimeMs;
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt,
    renewAt: expiresAt - Math.min(RENEW_LEAD_MS, lifetimeMs / 2),
  };
}

/** The epoch the clock runs for; `null` when stopped. */
let clockEpoch: number | null = null;
let renewTimer: ReturnType<typeof setTimeout> | undefined;
let expireTimer: ReturnType<typeof setTimeout> | undefined;
/** `expiresAt` of the credentials a renewal was already tried for: never tried twice. */
let triedFor: number | null = null;
let inFlight: Promise<void> | null = null;
let unsubscribe: (() => void) | null = null;

function running(): boolean {
  return clockEpoch !== null && clockEpoch === getEpoch();
}

function clearTimers(): void {
  clearTimeout(renewTimer);
  clearTimeout(expireTimer);
  renewTimer = undefined;
  expireTimer = undefined;
}

function delayUntil(instant: number): number {
  return Math.min(Math.max(0, instant - Date.now()), MAX_DELAY_MS);
}

function expire(): void {
  if (running()) void endSession('expired');
}

/** Sets the renewal and expiry timers for the current credentials. */
function schedule(): void {
  clearTimers();
  const clock = getCredentialsClock();
  if (!running() || clock === null) return;
  if (triedFor !== clock.expiresAt) {
    renewTimer = setTimeout(() => {
      void renew();
    }, delayUntil(clock.renewAt));
  }
  expireTimer = setTimeout(expire, delayUntil(clock.expiresAt));
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'visible') checkClock();
}

/**
 * Starts the renewal and expiry clock for the session `epoch` (called right after the session
 * starts). Does nothing when `epoch` is no longer the current one. The clock stops itself when the
 * session ends: its callbacks do nothing once the epoch changes (credentials dropped), and the
 * timers and listeners are removed when the session-end listeners run. (Subscribing here rather
 * than being stopped by `endSession` keeps `unauthorized` free of an import cycle through
 * `services/identity` and the HTTP client.)
 */
export function startClock(epoch: number): void {
  stopClock();
  if (epoch !== getEpoch() || getCredentialsClock() === null) return;
  clockEpoch = epoch;
  triedFor = null;
  schedule();
  unsubscribe = onSessionEnd(stopClock);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('focus', checkClock);
}

/** Stops the clock: timers cleared and listeners removed. A renewal in flight is discarded. */
export function stopClock(): void {
  clockEpoch = null;
  triedFor = null;
  clearTimers();
  unsubscribe?.();
  unsubscribe = null;
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('focus', checkClock);
}

/**
 * Compares the time with the credentials' instants, because background tabs throttle timers:
 * past `expiresAt` the session expires; past `renewAt` it renews (once per credentials).
 */
export function checkClock(): void {
  const clock = getCredentialsClock();
  if (!running() || clock === null) return;
  const now = Date.now();
  if (now >= clock.expiresAt) expire();
  else if (now >= clock.renewAt && triedFor !== clock.expiresAt) void renew();
}

/**
 * Renews the credentials with the refresh token: single-flight (concurrent callers share one
 * request) and never retried, because Identity treats a reused refresh token as theft (research
 * R5). `200` replaces both tokens and reschedules; `401` ends the session through the central
 * handler; any other failure is logged (status only) and the session runs until it expires. A
 * result that arrives after the session ended or restarted is discarded. Never rejects.
 */
export function renew(): Promise<void> {
  inFlight ??= renewOnce().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function renewOnce(): Promise<void> {
  const epoch = getEpoch();
  const refreshToken = getRefreshToken();
  const clock = getCredentialsClock();
  if (!running() || refreshToken === null || clock === null) return;
  triedFor = clock.expiresAt;
  clearTimeout(renewTimer);

  try {
    const tokens = await refresh(refreshToken);
    const credentials = credentialsFrom(tokens, Date.now());
    if (epoch !== getEpoch() || !replaceCredentials(epoch, credentials)) return;
    schedule();
  } catch (error) {
    if (epoch !== getEpoch()) return;
    const status = error instanceof ApiError ? error.status : 0;
    if (status === 401) {
      handleUnauthorized();
      return;
    }
    logger.warn('session renewal failed', { status });
  }
}
