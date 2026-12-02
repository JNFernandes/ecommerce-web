import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken } from '@/shared/store/session';
import {
  EXPLANATION_TEXT,
  explanationFixture,
  NOTIFICATIONS_REQUEST_ID,
  notificationFixture,
  notificationsHandlers,
} from '@/shared/test/handlers/notifications';
import { orderIds, OWN_CUSTOMER_ID, type RecordedRequest } from '@/shared/test/handlers/orders';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { ApiError } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import { listNotifications } from './notifications';

/**
 * Contract test: `GET /api/notifications` as `ecommerce-notifications/README.md` documents it
 * (specs/004-my-orders/contracts/notifications-api.md).
 */

const filters = { customerId: OWN_CUSTOMER_ID, orderId: orderIds.cancelled, limit: 20 };

async function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

/** Lets real I/O run until `requests` holds `count` requests (fake `setTimeout` stays put). */
async function untilCount(requests: readonly RecordedRequest[], count: number): Promise<void> {
  for (let turn = 0; turn < 1000 && requests.length < count; turn++) {
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
}

beforeEach(() => {
  setSessionNavigator(vi.fn(() => Promise.resolve()));
  startTestSession();
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
});

describe('Notifications contract', () => {
  it('should_send_the_filters_url_encoded_with_the_session_token', async () => {
    const list = notificationsHandlers.withExplanation();
    server.use(list.handler);
    await listNotifications({ ...filters, customerId: 'customer fake&1' });
    const url = new URL(list.requests[0]?.url ?? '');
    expect(url.pathname).toBe('/api/notifications');
    expect(url.search).toBe(`?customerId=customer+fake%261&orderId=${orderIds.cancelled}&limit=20`);
    expect(list.requests[0]?.headers.get('Authorization')).toBe('Bearer fake-access-token-1');
  });

  it('should_send_no_query_string_without_filters', async () => {
    const list = notificationsHandlers.items([]);
    server.use(list.handler);
    await listNotifications({});
    expect(new URL(list.requests[0]?.url ?? '').search).toBe('');
  });

  it('should_parse_a_page_and_strip_every_field_the_web_must_not_use', async () => {
    const explanation = explanationFixture();
    const unknown = notificationFixture({ type: 'SOMETHING_NEW', orderId: null });
    server.use(notificationsHandlers.items([explanation, unknown]).handler);
    const page = await listNotifications(filters);
    expect(page).toMatchObject({ total: 2, limit: 20, offset: 0 });
    expect(page.items[0]).toStrictEqual({
      id: explanation.id,
      customerId: OWN_CUSTOMER_ID,
      orderId: orderIds.cancelled,
      type: 'ORDER_FAILURE_EXPLANATION',
      message: EXPLANATION_TEXT,
      createdAt: explanation.createdAt,
    });
    expect(page.items[1]).toMatchObject({ type: 'SOMETHING_NEW', orderId: null });
    for (const field of [
      'suggestedAction',
      'source',
      'confidence',
      'promptVersion',
      'channel',
      'status',
      'sourceEventId',
    ]) {
      expect(page.items[0]).not.toHaveProperty(field);
    }
  });

  it('should_end_the_session_through_the_central_handler_on_401', async () => {
    server.use(notificationsHandlers.failure(401).handler);
    expect(await errorOf(listNotifications(filters))).toMatchObject({ status: 401 });
    expect(getAccessToken()).toBeNull();
  });

  it.each([
    [403, 'forbidden'],
    [422, 'badRequest'],
  ] as const)('should_reject_%s_as_%s_without_ending_the_session', async (status, messageKey) => {
    server.use(notificationsHandlers.failure(status).handler);
    const error = await errorOf(listNotifications(filters));
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status, messageKey, requestId: NOTIFICATIONS_REQUEST_ID });
    expect(getAccessToken()).not.toBeNull();
  });

  it('should_reject_503_after_the_bounded_read_retries', async () => {
    const list = notificationsHandlers.failure(503);
    server.use(list.handler);
    expect(await errorOf(listNotifications(filters))).toMatchObject({
      status: 503,
      messageKey: 'unavailable',
    });
    expect(list.requests).toHaveLength(3);
  });

  it('should_reject_a_read_that_never_answers_as_a_timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const list = notificationsHandlers.timeout();
    server.use(list.handler);
    const pending = errorOf(listNotifications(filters));
    for (let attempt = 1; attempt <= 3; attempt++) {
      await untilCount(list.requests, attempt);
      await vi.advanceTimersByTimeAsync(16_000);
    }
    expect(await pending).toMatchObject({ code: 'TIMEOUT', messageKey: 'timeout' });
  });

  it('should_reject_an_invalid_body', async () => {
    server.use(notificationsHandlers.invalidBody().handler);
    expect(await errorOf(listNotifications(filters))).toMatchObject({
      messageKey: 'invalidResponse',
    });
  });
});
