import { z } from 'zod';
import { apiRequest } from '../client';

/**
 * ecommerce-ai usage summary (`ecommerce-ai/docs/observability.md`, "Usage summary", and its
 * response model `UsageSummaryResponse`): `GET /usage/summary`, `ADMIN` only, behind the gateway
 * at `/api/ai/usage/summary` (route added by ecommerce-infra PR #30,
 * A-28, resolved). Consumed as in specs/007-admin-area/contracts/admin-api.md §3. It is not part
 * of the chat contract, so it lives apart from `assistant.ts`.
 */
export const aiUsagePaths = {
  summary: () => '/ai/usage/summary',
} as const;

/** The root of every TanStack Query key that holds usage data. */
export const AI_USAGE_QUERY_ROOT = ['ai-usage'] as const;

/** The documented `groupBy` values. */
export const USAGE_GROUPINGS = ['day', 'model', 'kind'] as const;
export type UsageGrouping = (typeof USAGE_GROUPINGS)[number];

/** The longest range the service accepts, in UTC days, both ends included. */
export const MAX_USAGE_RANGE_DAYS = 90;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int().nonnegative();
/** A share of `calls` in [0, 1] (A-29), `null` without calls. */
const rate = z.number().min(0).max(1).nullable();

/**
 * The measures of one group or of the whole range. `estimatedCostUsd` is a decimal string (a
 * Pydantic `Decimal`) and stays a string: it is never parsed or rounded (FR-024).
 */
export const usageMeasuresSchema = z.object({
  calls: count,
  inputTokens: count,
  outputTokens: count,
  estimatedCostUsd: z.string().regex(/^\d+(\.\d+)?$/),
  latencyP50Ms: count.nullable(),
  latencyP95Ms: count.nullable(),
  errorRate: rate,
  fallbackRate: rate,
  guardrailBlocks: count.nullable(),
});
export type UsageMeasures = z.infer<typeof usageMeasuresSchema>;

/** One group: the ISO day, the model id (`null`: no model answered) or the kind. */
export const usageGroupSchema = usageMeasuresSchema.extend({ key: z.string().nullable() });
export type UsageGroup = z.infer<typeof usageGroupSchema>;

/**
 * The summary of a range of UTC days. `groupBy` stays free text so an unknown grouping renders
 * neutrally; `groups` keep the service's key order; `totals` are the only source of totals.
 */
export const usageSummarySchema = z.object({
  from: isoDate,
  to: isoDate,
  groupBy: z.string().min(1),
  groups: z.array(usageGroupSchema).readonly(),
  totals: usageMeasuresSchema,
});
export type UsageSummary = z.infer<typeof usageSummarySchema>;

/**
 * The usage summary of `from`..`to` (UTC days, both included) grouped by `groupBy`. All three are
 * always sent, so the answer never depends on the service's own "today". A safe, abortable read
 * with the default timeout and bounded retries, and a fresh `X-Request-Id` (documented by
 * ecommerce-ai). `403` → `forbidden`, `422` → `badRequest`, `401` → the central handler.
 */
export function getUsageSummary(
  query: { readonly from: string; readonly to: string; readonly groupBy: UsageGrouping },
  options: { signal?: AbortSignal | undefined } = {},
): Promise<UsageSummary> {
  const params = new URLSearchParams({
    from: query.from,
    to: query.to,
    groupBy: query.groupBy,
  });
  return apiRequest(`${aiUsagePaths.summary()}?${params.toString()}`, {
    schema: usageSummarySchema,
    sendRequestId: true,
    auth: 'session',
    signal: options.signal,
  });
}
