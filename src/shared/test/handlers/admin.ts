import { delay, http, HttpResponse, type JsonBodyType } from 'msw';
import {
  graphqlOperation,
  type GraphqlAnswer,
  type OrderSummaryFixture,
  type RecordedRequest,
  type RecordingHandler,
} from './orders';

/**
 * MSW handlers for the US-07 admin reads (specs/007-admin-area/contracts/admin-api.md §6), shaped
 * exactly like the documented contracts: the `AdminOrders` GraphQL operation (the `orders` query
 * without `customerId`) and `GET /api/ai/usage/summary` (`ecommerce-ai/docs/observability.md`,
 * "Usage summary"). Every id, customer and model is obviously fake.
 *
 * Each scenario is a factory returning `{ handler, requests }`, like `handlers/orders.ts`:
 * `adminOrdersHandlers` record the GraphQL body (read it with `variablesOf`), `usageHandlers`
 * record the URL (read it with `usageQueryOf`).
 */

// ---------------------------------------------------------------------------------------------
// AdminOrders
// ---------------------------------------------------------------------------------------------

/** A fake UUID whose first 8 characters are `n` too, so short ids differ (`00000007`). */
export function adminOrderId(n: number): string {
  return `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

/** Fake customer `k` (1–3), as a UUID whose short id reads `C1000000`, `C2000000`, … */
export function adminCustomerId(k: number): string {
  return `c${k}000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
}

/** The three fake customers the admin fixtures spread their orders over. */
export const ADMIN_CUSTOMER_IDS = [adminCustomerId(1), adminCustomerId(2), adminCustomerId(3)];

/** Row `n` (1-based) of the platform list: customers rotate, newest first by placement time. */
export function adminRow(n: number, overrides: Partial<OrderSummaryFixture> = {}) {
  const minutes = String(59 - (n % 60)).padStart(2, '0');
  return {
    orderId: adminOrderId(n),
    customerId: ADMIN_CUSTOMER_IDS[(n - 1) % ADMIN_CUSTOMER_IDS.length] ?? adminCustomerId(1),
    status: n % 3 === 0 ? 'CANCELLED' : 'CONFIRMED',
    placedAt: `2026-12-03T10:${minutes}:00.000Z`,
    totalAmount: 10 * n,
    items: [{ quantity: 1 + (n % 2) }],
    ...overrides,
  } satisfies OrderSummaryFixture;
}

/** One pending, one confirmed and one cancelled order, each of a different customer. */
export const adminAllStatusRows: readonly OrderSummaryFixture[] = [
  adminRow(1, { status: 'PENDING' }),
  adminRow(2, { status: 'CONFIRMED' }),
  adminRow(3, { status: 'CANCELLED' }),
];

const ADMIN_ORDERS = 'AdminOrders';

const numberOr = (value: unknown, fallback: number) =>
  typeof value === 'number' ? value : fallback;

/** Answers `rows` filtered by the `status` variable and sliced by `offset` / `limit`. */
function servedRows(rows: readonly OrderSummaryFixture[]) {
  return graphqlOperation(ADMIN_ORDERS, (variables) => {
    const status = variables.status;
    const matching =
      typeof status === 'string' ? rows.filter((row) => row.status === status) : rows;
    const offset = numberOr(variables.offset, 0);
    const limit = numberOr(variables.limit, 20);
    const items = matching.slice(offset, offset + limit);
    return {
      data: {
        orders: {
          items,
          totalCount: matching.length,
          hasNextPage: offset + items.length < matching.length,
        },
      },
    };
  });
}

/** `AdminOrders` (every order on the platform), one factory per scenario. */
export const adminOrdersHandlers = {
  /** Pending, confirmed and cancelled orders of three customers, filtered by `status`. */
  allStatuses: () => servedRows(adminAllStatusRows),
  /** `n` rows (confirmed or cancelled) of three customers, paged by `offset` and `limit`. */
  paged: (n: number) => servedRows(Array.from({ length: n }, (_, i) => adminRow(i + 1))),
  /** Any rows, filtered and paged like the service. */
  rows: (rows: readonly OrderSummaryFixture[]) => servedRows(rows),
  /** Only cancelled orders exist. */
  cancelledOnly: () => servedRows([3, 6, 9].map((n) => adminRow(n, { status: 'CANCELLED' }))),
  empty: () => servedRows([]),
  /** One order whose status Orders added after this app (`ON_HOLD`). */
  unknownStatus: () => servedRows([adminRow(1, { status: 'ON_HOLD' })]),
  /** Answers `answers[n]` to the n-th request (the last one repeats). */
  sequence: (...answers: readonly GraphqlAnswer[]) =>
    graphqlOperation(
      ADMIN_ORDERS,
      (_variables, call) => answers[Math.min(call, answers.length - 1)] ?? { status: 500 },
    ),
  forbidden: () => graphqlOperation(ADMIN_ORDERS, () => ({ code: 'FORBIDDEN' })),
  unauthenticated: () => graphqlOperation(ADMIN_ORDERS, () => ({ code: 'UNAUTHENTICATED' })),
  /** The gateway's `503` (retried by the client as a safe read). */
  unavailable: () => graphqlOperation(ADMIN_ORDERS, () => ({ status: 503 })),
  /** Orders' own `SERVICE_UNAVAILABLE` GraphQL error. */
  serviceUnavailable: () => graphqlOperation(ADMIN_ORDERS, () => ({ code: 'SERVICE_UNAVAILABLE' })),
  server: () => graphqlOperation(ADMIN_ORDERS, () => ({ status: 500 })),
  invalid: () => graphqlOperation(ADMIN_ORDERS, () => ({ invalid: true })),
  never: () => graphqlOperation(ADMIN_ORDERS, () => ({ never: true })),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;

/** `data` of one `AdminOrders` page (for `sequence`). */
export const adminOrdersAnswer = (
  items: readonly OrderSummaryFixture[],
  { totalCount = items.length, hasNextPage = false } = {},
): GraphqlAnswer => ({ data: { orders: { items, totalCount, hasNextPage } } });

// ---------------------------------------------------------------------------------------------
// GET /api/ai/usage/summary
// ---------------------------------------------------------------------------------------------

export const usageUrls = { summary: '*/api/ai/usage/summary' } as const;

/** The request id the failing usage scenarios send in `X-Request-Id`. */
export const USAGE_REQUEST_ID = 'req-fake-usage-1';

/** An obviously fake model id. */
export const FAKE_MODEL_ID = 'claude-sonnet-fake';

/** The measures of one group or of `totals`, as ecommerce-ai returns them. */
export interface UsageMeasuresFixture {
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly estimatedCostUsd: string;
  readonly latencyP50Ms: number | null;
  readonly latencyP95Ms: number | null;
  readonly errorRate: number | null;
  readonly fallbackRate: number | null;
  readonly guardrailBlocks: number | null;
}

export interface UsageGroupFixture extends UsageMeasuresFixture {
  readonly key: string | null;
}

export interface UsageSummaryFixture {
  readonly from: string;
  readonly to: string;
  readonly groupBy: string;
  readonly groups: readonly UsageGroupFixture[];
  readonly totals: UsageMeasuresFixture;
}

/** The totals of the contract example (`groupBy=model`, the cost string with all its digits). */
export const usageTotalsFixture: UsageMeasuresFixture = {
  calls: 45,
  inputTokens: 51234,
  outputTokens: 8120,
  estimatedCostUsd: '0.275142',
  latencyP50Ms: 910,
  latencyP95Ms: 2480,
  errorRate: 0.0222,
  fallbackRate: 0.0667,
  guardrailBlocks: null,
};

/** The measures of a range without any call. */
export const noUsageMeasures: UsageMeasuresFixture = {
  calls: 0,
  inputTokens: 0,
  outputTokens: 0,
  estimatedCostUsd: '0.000000',
  latencyP50Ms: null,
  latencyP95Ms: null,
  errorRate: null,
  fallbackRate: null,
  guardrailBlocks: null,
};

/** The documented example answer for `groupBy=model`, with a `null` key (no model answered). */
export const usageByModelFixture: UsageSummaryFixture = {
  from: '2026-11-28',
  to: '2026-12-04',
  groupBy: 'model',
  groups: [
    {
      key: FAKE_MODEL_ID,
      calls: 42,
      inputTokens: 51234,
      outputTokens: 8120,
      estimatedCostUsd: '0.275142',
      latencyP50Ms: 910,
      latencyP95Ms: 2480,
      errorRate: 0.0238,
      fallbackRate: 0,
      guardrailBlocks: null,
    },
    {
      key: null,
      calls: 3,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: '0.000000',
      latencyP50Ms: null,
      latencyP95Ms: null,
      errorRate: 0,
      fallbackRate: 1,
      guardrailBlocks: null,
    },
  ],
  totals: usageTotalsFixture,
};

/** An answer for `groupBy=kind`: the two documented kinds and one this app does not know. */
export const usageByKindFixture: UsageSummaryFixture = {
  from: '2026-11-28',
  to: '2026-12-04',
  groupBy: 'kind',
  groups: [
    { ...usageTotalsFixture, key: 'chat', calls: 30, fallbackRate: 0 },
    { ...usageTotalsFixture, key: 'triage', calls: 12, estimatedCostUsd: '0.012000' },
    { ...noUsageMeasures, key: 'summarize-fake', calls: 3, errorRate: 0, fallbackRate: 0 },
  ],
  totals: usageTotalsFixture,
};

/** The UTC day `offset` days after `from` (`YYYY-MM-DD`). */
function dayAfter(from: string, offset: number): string {
  const [y = 0, m = 1, d = 1] = from.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

const DAY_CALLS = [5, 0, 12, 7, 3, 9, 9] as const;

/** `days` day groups from `from` (calls 5, 0, 12, … repeating; a zero day has null measures). */
export function usageByDay(days: number, from = '2026-11-28'): UsageSummaryFixture {
  const groups = Array.from({ length: days }, (_, i): UsageGroupFixture => {
    const calls = DAY_CALLS[i % DAY_CALLS.length] ?? 0;
    return calls === 0
      ? { ...noUsageMeasures, key: dayAfter(from, i), guardrailBlocks: 0 }
      : {
          key: dayAfter(from, i),
          calls,
          inputTokens: calls * 1000,
          outputTokens: calls * 150,
          estimatedCostUsd: `0.0${String(calls).padStart(2, '0')}000`,
          latencyP50Ms: 900 + i,
          latencyP95Ms: 2400 + i,
          errorRate: 0,
          fallbackRate: 0,
          guardrailBlocks: i % 2,
        };
  });
  const calls = groups.reduce((sum, group) => sum + group.calls, 0);
  return {
    from,
    to: dayAfter(from, days - 1),
    groupBy: 'day',
    groups,
    totals: {
      ...usageTotalsFixture,
      calls,
      inputTokens: calls * 1000,
      outputTokens: calls * 150,
      guardrailBlocks: groups.reduce((sum, group) => sum + (group.guardrailBlocks ?? 0), 0),
    },
  };
}

/** The query a recorded usage request carried (`from`, `to`, `groupBy`, …). */
export function usageQueryOf(request: RecordedRequest | undefined): Record<string, string> {
  if (!request) return {};
  return Object.fromEntries(new URL(request.url).searchParams);
}

/** What one usage read answers. */
export type UsageAnswer =
  { readonly body: JsonBodyType } | { readonly status: number } | { readonly never: true };

async function usageResponse(reply: UsageAnswer): Promise<Response> {
  if ('body' in reply) return HttpResponse.json(reply.body);
  if ('status' in reply) {
    return HttpResponse.json(
      { detail: 'Fake failure' },
      { status: reply.status, headers: { 'X-Request-Id': USAGE_REQUEST_ID } },
    );
  }
  await delay('infinite');
  return HttpResponse.json({});
}

/**
 * A recording `GET /api/ai/usage/summary` handler. `respond` gets the query (as sent) and how many
 * requests came before.
 */
function usage(
  respond: (query: Record<string, string>, call: number) => UsageAnswer,
): RecordingHandler {
  const requests: RecordedRequest[] = [];
  const handler = http.get(usageUrls.summary, ({ request }) => {
    const recorded = {
      url: request.url,
      method: request.method,
      headers: request.headers,
      body: undefined,
    };
    requests.push(recorded);
    return usageResponse(respond(usageQueryOf(recorded), requests.length - 1));
  });
  return { handler, requests };
}

/** `fixture` with the request's range and grouping echoed, as the service applies them. */
function echoed(fixture: UsageSummaryFixture, query: Record<string, string>): UsageAnswer {
  return {
    body: {
      ...fixture,
      from: query.from ?? fixture.from,
      to: query.to ?? fixture.to,
      groupBy: query.groupBy ?? fixture.groupBy,
    },
  };
}

/** `GET /api/ai/usage/summary`, one factory per documented answer. */
export const usageHandlers = {
  /** `days` day groups starting at the requested `from`. */
  byDay: (days = 7) =>
    usage((query) => echoed(usageByDay(days, query.from ?? '2026-11-28'), query)),
  byModel: () => usage((query) => echoed(usageByModelFixture, query)),
  byKind: () => usage((query) => echoed(usageByKindFixture, query)),
  /** Answers the fixture matching the requested `groupBy` (7 days for `day`). */
  byGrouping: () =>
    usage((query) => {
      if (query.groupBy === 'model') return echoed(usageByModelFixture, query);
      if (query.groupBy === 'kind') return echoed(usageByKindFixture, query);
      return echoed(usageByDay(7, query.from ?? '2026-11-28'), query);
    }),
  /** Any summary, echoing the requested range and grouping. */
  summary: (fixture: UsageSummaryFixture) => usage((query) => echoed(fixture, query)),
  /** No call in the range: no groups, zero counts, null rates and latencies. */
  noUsage: () =>
    usage((query) =>
      echoed(
        {
          ...usageByDay(1),
          groups: [],
          totals: { ...noUsageMeasures, guardrailBlocks: 0 },
        },
        query,
      ),
    ),
  /** Answers `answers[n]` to the n-th request (the last one repeats). */
  sequence: (...answers: readonly UsageAnswer[]) =>
    usage((_query, call) => answers[Math.min(call, answers.length - 1)] ?? { status: 500 }),
  unauthorized: () => usage(() => ({ status: 401 })),
  forbidden: () => usage(() => ({ status: 403 })),
  /** The service's `422` for a reversed or too long range. */
  rangeRefused: () => usage(() => ({ status: 422 })),
  unavailable: () => usage(() => ({ status: 503 })),
  server: () => usage(() => ({ status: 500 })),
  /** A numeric cost: the body fails the contract. */
  invalid: () =>
    usage((query) => ({
      body: {
        ...usageByModelFixture,
        ...query,
        totals: { ...usageTotalsFixture, estimatedCostUsd: 0.27 },
      },
    })),
  never: () => usage(() => ({ never: true })),
} as const satisfies Record<string, (...args: never[]) => RecordingHandler>;
