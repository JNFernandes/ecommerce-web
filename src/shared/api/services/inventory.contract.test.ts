import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken } from '@/shared/store/session';
import {
  inventoryError,
  inventoryHandlers,
  inventoryInvalid,
  inventoryUrls,
  productsFixture,
} from '@/shared/test/handlers/inventory';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { ApiError } from '../errors';
import { setSessionNavigator } from '../unauthorized';
import { getProduct, listProducts, priceOf, productPageSchema, productSchema } from './inventory';

/**
 * Contract tests: the schemas accept exactly what `ecommerce-inventory/README.md` documents
 * (specs/002-catalog/contracts/inventory-api.md) and the functions call it as documented.
 */

const pageFixture = { items: productsFixture, total: 5, limit: 200, offset: 0 };
/** The README's priced example (`GET /products/SKU-003`, US-05). */
const hub = {
  id: 'SKU-003',
  name: 'USB-C Hub',
  availableQuantity: 100,
  price: { amount: 19.99, currency: 'EUR' },
};
/** The README's product without a price. */
const legacy = { id: 'SKU-LEGACY', name: 'SKU-LEGACY', availableQuantity: 3, price: null };

let navigate: ReturnType<typeof vi.fn<(to: string) => Promise<void>>>;

beforeEach(() => {
  navigate = vi.fn<(to: string) => Promise<void>>(() => Promise.resolve());
  setSessionNavigator(navigate);
});

afterEach(() => {
  resetSession();
  vi.restoreAllMocks();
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

describe('productSchema', () => {
  it('should_accept_the_documented_product', () => {
    expect(productSchema.parse(hub)).toEqual(hub);
  });

  it('should_strip_extra_fields', () => {
    expect(productSchema.parse({ ...hub, colour: 'grey' })).toEqual(hub);
  });

  it('should_accept_the_documented_product_without_a_price', () => {
    expect(productSchema.parse(legacy)).toEqual(legacy);
  });

  it('should_accept_a_product_from_before_the_price_existed', () => {
    const withoutPrice = { id: hub.id, name: hub.name, availableQuantity: hub.availableQuantity };
    expect(productSchema.parse(withoutPrice).price).toBeUndefined();
  });

  it.each([
    ['a number', 10],
    ['a string amount', { amount: '19.99', currency: 'EUR' }],
    ['a missing currency', { amount: 19.99 }],
  ])('should_still_parse_a_product_whose_price_is_%s', (_label, price) => {
    const parsed = productSchema.parse({ ...hub, price });
    expect(parsed.price).toBeNull();
    expect(priceOf(parsed)).toBeNull();
  });

  it.each([
    ['a quantity of -1', -1],
    ['a quantity of 2.5', 2.5],
  ])('should_accept_%s', (_label, availableQuantity) => {
    expect(productSchema.parse({ ...hub, availableQuantity }).availableQuantity).toBe(
      availableQuantity,
    );
  });

  it.each([
    ['a missing id', { ...hub, id: undefined }],
    ['an empty id', { ...hub, id: '' }],
    ['a missing name', { ...hub, name: undefined }],
    ['an empty name', { ...hub, name: '' }],
    ['a missing availableQuantity', { id: hub.id, name: hub.name }],
    ['a null availableQuantity', { ...hub, availableQuantity: null }],
    ['a string availableQuantity', { ...hub, availableQuantity: '100' }],
  ])('should_reject_%s', (_label, body) => {
    expect(productSchema.safeParse(body).success).toBe(false);
  });
});

describe('priceOf', () => {
  it('should_read_the_documented_price', () => {
    expect(priceOf(productSchema.parse(hub))).toEqual({ amount: 19.99, currency: 'EUR' });
  });

  it('should_give_no_price_for_a_null_or_missing_price', () => {
    expect(priceOf(legacy)).toBeNull();
    expect(priceOf({})).toBeNull();
  });

  it.each([
    ['zero', { amount: 0, currency: 'EUR' }],
    ['a negative amount', { amount: -1, currency: 'EUR' }],
    ['an infinite amount', { amount: Infinity, currency: 'EUR' }],
    ['an unsupported currency', { amount: 19.99, currency: 'XYZ' }],
    ['a lower-case currency', { amount: 19.99, currency: 'eur' }],
  ])('should_give_no_price_for_%s', (_label, price) => {
    expect(priceOf({ price })).toBeNull();
  });
});

describe('productPageSchema', () => {
  it('should_accept_the_documented_page', () => {
    expect(productPageSchema.parse(pageFixture)).toEqual(pageFixture);
  });

  it('should_strip_extra_fields', () => {
    expect(productPageSchema.parse({ ...pageFixture, next: 'x' })).toEqual(pageFixture);
  });

  it.each([
    ['a negative total', { ...pageFixture, total: -1 }],
    ['a fractional total', { ...pageFixture, total: 2.5 }],
    ['missing items', { total: 5, limit: 200, offset: 0 }],
    ['an invalid item', { ...pageFixture, items: [{ id: 'SKU-001', name: 'Wireless Mouse' }] }],
  ])('should_reject_%s', (_label, body) => {
    expect(productPageSchema.safeParse(body).success).toBe(false);
  });
});

describe('listProducts', () => {
  it('should_request_the_first_200_products_without_authorization', async () => {
    startTestSession();
    let url = '';
    let authorization: string | null = 'unset';
    server.use(
      http.get(inventoryUrls.list, ({ request }) => {
        url = request.url;
        authorization = request.headers.get('Authorization');
        return HttpResponse.json(pageFixture);
      }),
    );
    await expect(listProducts()).resolves.toEqual(pageFixture);
    const sent = new URL(url);
    expect(sent.pathname).toBe('/api/inventory/products');
    expect(sent.search).toBe('?limit=200&offset=0');
    expect(authorization).toBeNull();
  });

  it('should_reject_an_invalid_body_as_invalid_response', async () => {
    server.use(inventoryInvalid('list'));
    const error = await failure(listProducts());
    expect(error.code).toBe('INVALID_RESPONSE');
  });

  it('should_carry_the_request_id_of_a_failure', async () => {
    server.use(inventoryError('list', 500, { 'X-Request-Id': 'req-fake-1' }));
    const error = await failure(listProducts());
    expect(error.status).toBe(500);
    expect(error.requestId).toBe('req-fake-1');
  });
});

describe('getProduct', () => {
  it('should_get_one_product', async () => {
    server.use(...inventoryHandlers);
    await expect(getProduct('SKU-003')).resolves.toEqual(hub);
  });

  it('should_encode_the_id_in_the_path', async () => {
    let url = '';
    server.use(
      http.get(inventoryUrls.product, ({ request }) => {
        url = request.url;
        return HttpResponse.json({ ...hub, id: 'a/b' });
      }),
    );
    await getProduct('a/b');
    expect(new URL(url).pathname).toBe('/api/inventory/products/a%2Fb');
  });

  it('should_reject_an_invalid_body_as_invalid_response', async () => {
    server.use(inventoryInvalid('product'));
    const error = await failure(getProduct('SKU-001'));
    expect(error.code).toBe('INVALID_RESPONSE');
  });

  it('should_not_retry_a_404', async () => {
    let calls = 0;
    server.use(
      http.get(inventoryUrls.product, () => {
        calls++;
        return HttpResponse.json({ status: 404 }, { status: 404 });
      }),
    );
    const error = await failure(getProduct('SKU-999'));
    expect(error.status).toBe(404);
    expect(calls).toBe(1);
  });

  it('should_not_end_the_session_on_a_401', async () => {
    startTestSession();
    server.use(inventoryError('product', 401));
    const error = await failure(getProduct('SKU-001'));
    expect(error.status).toBe(401);
    expect(getAccessToken()).toBe('fake-access-token-1');
    expect(navigate).not.toHaveBeenCalled();
  });
});
