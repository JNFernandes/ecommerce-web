/** Base path of every API call: the gateway prefix, reached through the same origin. */
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? '/api';

/** Default per-request timeout. The gateway waits up to 30 s for response headers. */
export const DEFAULT_TIMEOUT_MS = 15_000;

/** Bounded retries for safe reads only (principle IV). */
export const READ_RETRY = { attempts: 2, baseDelayMs: 300 } as const;
