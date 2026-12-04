import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { ADMIN, CUSTOMER, mockIdentity, signInWithForm } from './identity';

/**
 * The admin area's services mocked with `page.route` (specs/007-admin-area contracts/admin-api.md):
 * `AdminOrders` and `OrderDetail` on `POST /api/graphql`, and `GET /api/ai/usage/summary`. Every
 * id, customer and model is obviously fake.
 */

/**
 * A fake UUID for `n` whose first 8 characters (the short id) differ per `n`:
 * `0000000N-0000-4000-8000-00000000000N`, or `C000000N-…` for a customer.
 */
const fakeUuid = (lead: string, n: number) =>
  `${lead}${String(n).padStart(8 - lead.length, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Three fake customers, so the list shows orders of more than one. */
export const ADMIN_CUSTOMERS = [1, 2, 3].map((n) => fakeUuid('c', n));

export interface AdminOrderMock {
  readonly orderId: string;
  readonly customerId: string;
  readonly status: string;
  readonly placedAt: string;
  readonly confirmedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancellationReason: string | null;
  readonly totalAmount: number;
  readonly items: readonly {
    readonly productId: string;
    readonly quantity: number;
    readonly unitPrice: number;
    readonly subtotal: number;
  }[];
}

/** Order `n` (1-based, newest first): every third is cancelled, the rest confirmed. */
function adminOrder(n: number): AdminOrderMock {
  const cancelled = n % 3 === 0;
  const placedAt = new Date(Date.UTC(2026, 11, 3, 23, 0) - n * 60_000).toISOString();
  const decidedAt = new Date(Date.parse(placedAt) + 5_000).toISOString();
  const quantity = 1 + (n % 2);
  const unitPrice = 10 + n;
  return {
    orderId: fakeUuid('', n),
    customerId: ADMIN_CUSTOMERS[(n - 1) % ADMIN_CUSTOMERS.length] ?? 'c-fake',
    status: cancelled ? 'CANCELLED' : 'CONFIRMED',
    placedAt,
    confirmedAt: cancelled ? null : decidedAt,
    cancelledAt: cancelled ? decidedAt : null,
    cancellationReason: cancelled ? 'Fake: payment failed' : null,
    totalAmount: quantity * unitPrice,
    items: [{ productId: `SKU-FAKE-${n}`, quantity, unitPrice, subtotal: quantity * unitPrice }],
  };
}

/** 25 orders: more than one page of 20, so "Load more" shows. */
export const ADMIN_ORDERS: readonly AdminOrderMock[] = Array.from({ length: 25 }, (_, i) =>
  adminOrder(i + 1),
);

interface GraphqlBody {
  readonly query?: string;
  readonly variables?: Record<string, unknown>;
}

const operationOf = (body: GraphqlBody | null): string | undefined =>
  body?.query ? /^\s*query\s+(\w+)/.exec(body.query)?.[1] : undefined;

const numberOr = (value: unknown, fallback: number) =>
  typeof value === 'number' ? value : fallback;

/**
 * Answers `AdminOrders` (status filter and paging from the variables, like the service) and
 * `OrderDetail` for any listed order. Records each operation with its variables.
 */
export async function mockAdminOrders(page: Page) {
  const requests: { operation: string; variables: Record<string, unknown> }[] = [];
  await page.route('**/api/graphql', async (route) => {
    const body = route.request().postDataJSON() as GraphqlBody | null;
    const operation = operationOf(body);
    const variables = body?.variables ?? {};
    if (operation === 'AdminOrders') {
      requests.push({ operation, variables });
      const status = typeof variables.status === 'string' ? variables.status : null;
      const matching = ADMIN_ORDERS.filter((order) => status === null || order.status === status);
      const offset = numberOr(variables.offset, 0);
      const limit = numberOr(variables.limit, 20);
      const items = matching.slice(offset, offset + limit).map((order) => ({
        orderId: order.orderId,
        customerId: order.customerId,
        status: order.status,
        placedAt: order.placedAt,
        totalAmount: order.totalAmount,
        items: order.items.map(({ quantity }) => ({ quantity })),
      }));
      return route.fulfill({
        json: {
          data: {
            orders: {
              items,
              totalCount: matching.length,
              hasNextPage: offset + items.length < matching.length,
            },
          },
        },
      });
    }
    if (operation === 'OrderDetail') {
      requests.push({ operation, variables });
      const order = ADMIN_ORDERS.find((candidate) => candidate.orderId === variables.orderId);
      return route.fulfill({ json: { data: { order: order ?? null } } });
    }
    return route.fallback();
  });
  return { requests };
}

/** A fake model id, plainly not a real one. */
export const FAKE_MODEL = 'claude-sonnet-fake';

const measures = (calls: number) => ({
  calls,
  inputTokens: calls * 1000,
  outputTokens: calls * 150,
  estimatedCostUsd: `0.${String(calls * 6114).padStart(6, '0')}`,
  latencyP50Ms: calls === 0 ? null : 900,
  latencyP95Ms: calls === 0 ? null : 2400,
  errorRate: calls === 0 ? null : 0,
  fallbackRate: calls === 0 ? null : 0,
  guardrailBlocks: null as number | null,
});

/** `YYYY-MM-DD` days from `from` to `to`, both included (UTC). */
function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let ms = Date.parse(from); ms <= Date.parse(to); ms += 86_400_000) {
    days.push(new Date(ms).toISOString().slice(0, 10));
  }
  return days;
}

/** The documented summary for a query: day groups, a model group with a `null` key, or kinds. */
function usageSummary(from: string, to: string, groupBy: string) {
  if (groupBy === 'model') {
    return {
      from,
      to,
      groupBy,
      groups: [
        { key: FAKE_MODEL, ...measures(40) },
        { key: null, ...measures(5) },
      ],
      totals: measures(45),
    };
  }
  if (groupBy === 'kind') {
    return {
      from,
      to,
      groupBy,
      groups: [
        { key: 'chat', ...measures(30) },
        { key: 'triage', ...measures(15) },
      ],
      totals: measures(45),
    };
  }
  const groups = daysBetween(from, to).map((key, i) => ({
    key,
    ...measures(i % 3),
    guardrailBlocks: i % 2,
  }));
  const calls = groups.reduce((sum, group) => sum + group.calls, 0);
  const blocks = groups.reduce((sum, group) => sum + group.guardrailBlocks, 0);
  return { from, to, groupBy, groups, totals: { ...measures(calls), guardrailBlocks: blocks } };
}

/** Answers `GET /api/ai/usage/summary` for the requested range and grouping; records the queries. */
export async function mockUsage(page: Page) {
  const queries: Record<string, string>[] = [];
  await page.route('**/api/ai/usage/summary**', async (route) => {
    const query = Object.fromEntries(new URL(route.request().url()).searchParams);
    queries.push(query);
    const { from = '', to = '', groupBy = 'day' } = query;
    return route.fulfill({ json: usageSummary(from, to, groupBy) });
  });
  return { queries };
}

/** Every request URL the page makes, to prove what was (and was not) requested. */
export function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    urls.push(request.url());
  });
  return urls;
}

/** The built files of the admin chunks (`src/features/admin/index.ts` and `pages.ts`). */
export function adminChunkFiles(): string[] {
  const manifest = JSON.parse(readFileSync('dist/.vite/manifest.json', 'utf8')) as Record<
    string,
    { readonly file: string }
  >;
  return ['src/features/admin/index.ts', 'src/features/admin/pages.ts'].map((source) => {
    const entry = manifest[source];
    if (!entry) throw new Error(`No built chunk for ${source}`);
    return entry.file;
  });
}

/** Mocks Identity (as `profile`), opens `path` and signs in through the form to come back. */
export async function signInAt(page: Page, path: string, profile: typeof ADMIN | typeof CUSTOMER) {
  await page.goto(`/sign-in?returnTo=${encodeURIComponent(path)}`);
  await signInWithForm(page, profile.email);
  await expect(page).toHaveURL(path);
}

/** An administrator, signed in, with the admin services mocked. */
export async function signInAsAdmin(page: Page, path = '/') {
  await mockIdentity(page, { profile: ADMIN });
  const orders = await mockAdminOrders(page);
  const usage = await mockUsage(page);
  await signInAt(page, path, ADMIN);
  return { orders, usage };
}
