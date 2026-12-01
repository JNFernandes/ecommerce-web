import { delay, http, HttpResponse, type JsonBodyType } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { getAccessToken } from '@/shared/store/session';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { graphqlQuery } from './graphql';
import { setSessionNavigator } from './unauthorized';

const query = 'query GetOrder($orderId: ID!) { order(orderId: $orderId) { orderId status } }';
const dataSchema = z.object({
  order: z.object({ orderId: z.string(), status: z.string() }).nullable(),
});

afterEach(() => {
  resetSession();
});

function respondWith(body: JsonBodyType) {
  server.use(http.post('/api/graphql', () => HttpResponse.json(body)));
}

describe('graphqlQuery', () => {
  it('should_send_the_query_with_variables_and_return_validated_data', async () => {
    let sent: unknown;
    server.use(
      http.post('/api/graphql', async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json({
          data: { order: { orderId: 'order-fake-1', status: 'PENDING' } },
        });
      }),
    );
    await expect(graphqlQuery(query, { orderId: 'order-fake-1' }, dataSchema)).resolves.toEqual({
      order: { orderId: 'order-fake-1', status: 'PENDING' },
    });
    expect(sent).toEqual({ query, variables: { orderId: 'order-fake-1' } });
  });

  it('should_treat_a_null_order_as_not_found_data_not_an_error', async () => {
    respondWith({ data: { order: null } });
    await expect(graphqlQuery(query, { orderId: 'x' }, dataSchema)).resolves.toEqual({
      order: null,
    });
  });

  it('should_route_unauthenticated_errors_through_the_central_handler', async () => {
    const navigate = vi.fn(() => Promise.resolve());
    setSessionNavigator(navigate);
    startTestSession();
    respondWith({ errors: [{ message: 'x', extensions: { code: 'UNAUTHENTICATED' } }] });
    await expect(graphqlQuery(query, {}, dataSchema)).rejects.toMatchObject({
      status: 401,
      messageKey: 'unauthorized',
    });
    expect(getAccessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['FORBIDDEN', 403, 'forbidden'],
    ['BAD_USER_INPUT', 400, 'badRequest'],
    ['SERVICE_UNAVAILABLE', 503, 'unavailable'],
    ['SOMETHING_NEW', 500, 'server'],
  ])('should_normalise_%s', async (code, status, messageKey) => {
    respondWith({ data: null, errors: [{ message: 'raw text', extensions: { code } }] });
    await expect(graphqlQuery(query, {}, dataSchema)).rejects.toMatchObject({
      status,
      code,
      messageKey,
    });
  });

  it('should_reject_data_that_does_not_match_the_schema', async () => {
    respondWith({ data: { order: { orderId: 1 } } });
    await expect(graphqlQuery(query, {}, dataSchema)).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('should_use_a_generic_code_when_an_error_has_none', async () => {
    respondWith({ errors: [{ message: 'raw text' }] });
    await expect(graphqlQuery(query, {}, dataSchema)).rejects.toMatchObject({
      code: 'GRAPHQL_ERROR',
    });
  });

  it('should_send_the_session_bearer_token', async () => {
    startTestSession();
    let authorization: string | null = null;
    server.use(
      http.post('/api/graphql', ({ request }) => {
        authorization = request.headers.get('Authorization');
        return HttpResponse.json({ data: { order: null } });
      }),
    );
    await graphqlQuery(query, { orderId: 'x' }, dataSchema);
    expect(authorization).toBe('Bearer fake-access-token-1');
  });

  it('should_abort_the_query_when_the_session_ends', async () => {
    startTestSession();
    server.use(
      http.post('/api/graphql', async () => {
        await delay('infinite');
        return HttpResponse.json({ data: null });
      }),
    );
    const pending = graphqlQuery(query, { orderId: 'x' }, dataSchema);
    resetSession();
    await expect(pending).rejects.toMatchObject({ code: 'ABORTED' });
  });

  it('should_end_the_session_only_once_for_concurrent_unauthenticated_errors', async () => {
    const navigate = vi.fn(() => Promise.resolve());
    setSessionNavigator(navigate);
    startTestSession();
    respondWith({ errors: [{ message: 'x', extensions: { code: 'UNAUTHENTICATED' } }] });
    await Promise.allSettled([
      graphqlQuery(query, {}, dataSchema),
      graphqlQuery(query, {}, dataSchema),
    ]);
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
