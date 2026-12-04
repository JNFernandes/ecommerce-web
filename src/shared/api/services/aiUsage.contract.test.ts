import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  usageByDay,
  usageByKindFixture,
  usageByModelFixture,
  usageHandlers,
  usageQueryOf,
  usageTotalsFixture,
} from '@/shared/test/handlers/admin';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession, testAdminProfile } from '@/shared/test/session';
import { setSessionNavigator } from '../unauthorized';
import {
  AI_USAGE_QUERY_ROOT,
  aiUsagePaths,
  getUsageSummary,
  MAX_USAGE_RANGE_DAYS,
  USAGE_GROUPINGS,
  usageGroupSchema,
  usageMeasuresSchema,
  usageSummarySchema,
} from './aiUsage';

/**
 * Contract tests: the request and the schema match `ecommerce-ai/docs/observability.md` ("Usage
 * summary") and its response model (specs/007-admin-area/contracts/admin-api.md §3 and §5).
 */

beforeEach(() => {
  setSessionNavigator(vi.fn(() => Promise.resolve()));
  startTestSession(testAdminProfile);
});

afterEach(() => {
  resetSession();
});

describe('AI usage summary contract', () => {
  it('should_export_the_documented_constants', () => {
    expect(AI_USAGE_QUERY_ROOT).toEqual(['ai-usage']);
    expect(USAGE_GROUPINGS).toEqual(['day', 'model', 'kind']);
    expect(MAX_USAGE_RANGE_DAYS).toBe(90);
    expect(aiUsagePaths.summary()).toBe('/ai/usage/summary');
  });

  it.each([
    ['day', usageByDay(7)],
    ['model', usageByModelFixture],
    ['kind', usageByKindFixture],
  ] as const)('should_parse_the_documented_answer_grouped_by_%s', (_groupBy, fixture) => {
    expect(usageSummarySchema.parse(fixture)).toEqual(fixture);
  });

  it('should_accept_a_null_key_and_null_latencies_rates_and_guardrail_blocks', () => {
    const group = usageByModelFixture.groups[1];
    expect(usageGroupSchema.parse(group)).toMatchObject({ key: null, latencyP50Ms: null });
    expect(
      usageMeasuresSchema.parse({
        ...usageTotalsFixture,
        latencyP50Ms: null,
        latencyP95Ms: null,
        errorRate: null,
        fallbackRate: null,
        guardrailBlocks: null,
      }),
    ).toMatchObject({ errorRate: null, fallbackRate: null, guardrailBlocks: null });
  });

  it.each(['0.275142', '12.000000', '0', '3'])('should_keep_every_digit_of_the_cost_%s', (cost) => {
    expect(
      usageMeasuresSchema.parse({ ...usageTotalsFixture, estimatedCostUsd: cost }).estimatedCostUsd,
    ).toBe(cost);
  });

  it('should_accept_an_unknown_grouping_as_text', () => {
    expect(usageSummarySchema.parse({ ...usageByKindFixture, groupBy: 'hour' }).groupBy).toBe(
      'hour',
    );
  });

  it.each([
    ['a numeric cost', { totals: { ...usageTotalsFixture, estimatedCostUsd: 0.275142 } }],
    [
      'a cost that is not a decimal',
      { totals: { ...usageTotalsFixture, estimatedCostUsd: '1e-6' } },
    ],
    ['a negative cost', { totals: { ...usageTotalsFixture, estimatedCostUsd: '-1.00' } }],
    ['a rate above 1', { totals: { ...usageTotalsFixture, errorRate: 1.5 } }],
    ['a negative rate', { totals: { ...usageTotalsFixture, fallbackRate: -0.1 } }],
    ['a missing totals', { totals: undefined }],
    ['a negative count', { totals: { ...usageTotalsFixture, calls: -1 } }],
    ['a fractional count', { totals: { ...usageTotalsFixture, inputTokens: 1.5 } }],
    ['a negative latency', { totals: { ...usageTotalsFixture, latencyP95Ms: -3 } }],
    ['a malformed from', { from: '28/11/2026' }],
    ['a malformed to', { to: '2026-12-4' }],
    ['groups that are not a list', { groups: {} }],
  ])('should_reject_%s', (_label, change) => {
    expect(usageSummarySchema.safeParse({ ...usageByModelFixture, ...change }).success).toBe(false);
  });

  it('should_send_from_to_and_group_by_with_the_token_and_a_request_id', async () => {
    const answer = usageHandlers.byModel();
    server.use(answer.handler);

    const summary = await getUsageSummary({
      from: '2026-11-28',
      to: '2026-12-04',
      groupBy: 'model',
    });

    expect(summary).toEqual(usageByModelFixture);
    expect(answer.requests).toHaveLength(1);
    const [request] = answer.requests;
    const url = new URL(request?.url ?? '');
    expect(request?.method).toBe('GET');
    expect(url.pathname).toBe('/api/ai/usage/summary');
    expect(url.search).toBe('?from=2026-11-28&to=2026-12-04&groupBy=model');
    expect(usageQueryOf(request)).toStrictEqual({
      from: '2026-11-28',
      to: '2026-12-04',
      groupBy: 'model',
    });
    expect(request?.headers.get('Authorization')).toBe('Bearer fake-access-token-1');
    expect(request?.headers.get('Accept')).toBe('application/json');
    expect(request?.headers.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
    expect(request?.headers.get('Content-Type')).toBeNull();
  });
});
