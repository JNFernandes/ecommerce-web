import type { Page } from '@playwright/test';

/**
 * ecommerce-orders mocked with `page.route`, shaped like specs/003-cart-checkout/contracts/
 * orders-api.md. Every value is obviously fake.
 */

/** A fake order id (UUID shape, as `POST /api/orders` returns it). */
export const PLACED_ORDER_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

/** The `order` of the `PlacedOrder` query, or `null` while the read model has not projected it. */
export interface PlacedOrderMock {
  readonly orderId: string;
  readonly status: string;
  readonly totalAmount: number | null;
  readonly placedAt: string | null;
}

export const PENDING_ORDER: PlacedOrderMock = {
  orderId: PLACED_ORDER_ID,
  status: 'PENDING',
  totalAmount: 39.98,
  placedAt: '2026-12-01T10:00:00.000Z',
};

/** How `POST /api/orders` answers: `'created'` (`201 { orderId }`) or an error status. */
export type PlaceAnswer = 'created' | number;

export interface OrdersMockOptions {
  /** What the `PlacedOrder` query answers (default: a pending order). */
  readonly order?: PlacedOrderMock | null;
  /** How placing answers (default `503`, so a test that must not place notices if it does). */
  readonly place?: PlaceAnswer;
}

/**
 * Answers `POST /api/graphql` operation `PlacedOrder` with `order`, and records every
 * `POST /api/orders` and answers it per `place` (a `503` unless the test places orders).
 * `setOrder` and `setPlace` change the answers mid-test.
 */
export async function mockOrders(
  page: Page,
  { order = PENDING_ORDER, place = 503 }: OrdersMockOptions = {},
) {
  const placeRequests: unknown[] = [];
  const orderQueries: unknown[] = [];
  let current = order;
  let placeAnswer = place;

  await page.route('**/api/orders', async (route) => {
    const request = route.request();
    if (request.method() !== 'POST') return route.fallback();
    placeRequests.push(request.postDataJSON());
    if (placeAnswer === 'created') {
      return route.fulfill({ status: 201, json: { orderId: PLACED_ORDER_ID } });
    }
    return route.fulfill({
      status: placeAnswer,
      json: { statusCode: placeAnswer, message: 'fake failure', error: 'Fake Error' },
    });
  });

  await page.route('**/api/graphql', async (route) => {
    const request = route.request();
    const body = request.postDataJSON() as { operationName?: string; query?: string } | null;
    const isPlacedOrder =
      body?.operationName === 'PlacedOrder' || body?.query?.includes('query PlacedOrder') === true;
    if (!isPlacedOrder) return route.fallback();
    orderQueries.push(body);
    return route.fulfill({ json: { data: { order: current } } });
  });

  return {
    placeRequests,
    orderQueries,
    setOrder: (next: PlacedOrderMock | null) => {
      current = next;
    },
    setPlace: (next: PlaceAnswer) => {
      placeAnswer = next;
    },
  };
}
