import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken } from '@/shared/store/session';
import { USAGE_REQUEST_ID, usageByDay, usageHandlers } from '@/shared/test/handlers/admin';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { ApiError } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import { getUsageSummary } from './aiUsage';

vi.mock('../config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config')>()),
  // Real backoff timing is the client's concern (client.test.ts); keep retries instant here.
  READ_RETRY: { attempts: 2, baseDelayMs: 1 },
}));

const query = { from: '2026-11-28', to: '2026-12-04', groupBy: 'day' } as const;

let navigate: ReturnType<typeof vi.fn<(to: string) => Promise<void>>>;

beforeEach(() => {
  navigate = vi.fn<(to: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
  startTestSession(testAdminProfile);
});

afterEach(() => {
  resetSession();
});

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('expected the request to fail');
}

describe('getUsageSummary', () => {
  it('should_resolve_the_parsed_summary', async () => {
    server.use(usageHandlers.byDay(7).handler);
    await expect(getUsageSummary(query)).resolves.toEqual(usageByDay(7));
  });

  it('should_map_403_to_forbidden_without_retrying_or_ending_the_session', async () => {
    const answer = usageHandlers.forbidden();
    server.use(answer.handler);
    expect(await failure(getUsageSummary(query))).toMatchObject({
      status: 403,
      code: 'HTTP_403',
      messageKey: 'forbidden',
    });
    expect(answer.requests).toHaveLength(1);
    expect(getAccessToken()).not.toBeNull();
  });

  it('should_map_422_to_bad_request_without_retrying', async () => {
    const answer = usageHandlers.rangeRefused();
    server.use(answer.handler);
    expect(await failure(getUsageSummary(query))).toMatchObject({
      status: 422,
      messageKey: 'badRequest',
    });
    expect(answer.requests).toHaveLength(1);
  });

  it('should_retry_503_then_report_unavailable_with_the_request_id', async () => {
    const answer = usageHandlers.unavailable();
    server.use(answer.handler);
    const error = await failure(getUsageSummary(query));
    expect(error).toMatchObject({ status: 503, messageKey: 'unavailable' });
    expect(error.requestId).toBe(USAGE_REQUEST_ID);
    expect(answer.requests).toHaveLength(3);
  });

  it('should_recover_when_a_retry_succeeds', async () => {
    const answer = usageHandlers.sequence({ status: 503 }, { body: usageByDay(7) });
    server.use(answer.handler);
    await expect(getUsageSummary(query)).resolves.toEqual(usageByDay(7));
    expect(answer.requests).toHaveLength(2);
  });

  it('should_hand_401_to_the_central_handler_only', async () => {
    const answer = usageHandlers.unauthorized();
    server.use(answer.handler);
    expect(await failure(getUsageSummary(query))).toMatchObject({ messageKey: 'unauthorized' });
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(answer.requests).toHaveLength(1);
  });

  it('should_reject_an_invalid_body', async () => {
    server.use(usageHandlers.invalid().handler);
    expect(await failure(getUsageSummary(query))).toMatchObject({
      code: 'INVALID_RESPONSE',
      messageKey: 'invalidResponse',
    });
  });

  it('should_reject_as_aborted_when_the_signal_aborts', async () => {
    const answer = usageHandlers.never();
    server.use(answer.handler);
    const controller = new AbortController();
    const pending = failure(getUsageSummary(query, { signal: controller.signal }));
    await vi.waitFor(() => {
      expect(answer.requests).toHaveLength(1);
    });
    controller.abort();
    await expect(pending).resolves.toMatchObject({ code: 'ABORTED' });
  });
});
