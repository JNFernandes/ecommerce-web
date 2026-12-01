import { z } from 'zod';
import { apiRequest, parseResponse } from './client';
import { ApiError, type ApiMessageKey } from './errors';
import { handleUnauthorized } from './unauthorized';

/** Path of the Orders GraphQL read model behind the gateway (`/api/graphql`). */
export const GRAPHQL_PATH = '/graphql';

const envelopeSchema = z.object({
  data: z.unknown().optional(),
  errors: z
    .array(
      z.object({
        message: z.string(),
        extensions: z.object({ code: z.string().optional() }).loose().optional(),
      }),
    )
    .optional(),
});

/** GraphQL error codes documented by ecommerce-orders, mapped onto HTTP-like statuses. */
const CODE_STATUS: Record<string, { status: number; messageKey: ApiMessageKey }> = {
  UNAUTHENTICATED: { status: 401, messageKey: 'unauthorized' },
  FORBIDDEN: { status: 403, messageKey: 'forbidden' },
  BAD_USER_INPUT: { status: 400, messageKey: 'badRequest' },
  GRAPHQL_VALIDATION_FAILED: { status: 400, messageKey: 'badRequest' },
  SERVICE_UNAVAILABLE: { status: 503, messageKey: 'unavailable' },
};

/**
 * Runs one GraphQL query with variables (never string interpolation, principle II). GraphQL
 * reports failures with HTTP 200, so `errors` is checked first and normalised into `ApiError`;
 * `UNAUTHENTICATED` goes through the central 401 handler. Runs in the client's `'session'` auth
 * mode (bearer token, aborted when the session ends). Queries are safe reads and may retry.
 */
export async function graphqlQuery<S extends z.ZodType>(
  query: string,
  variables: Readonly<Record<string, unknown>>,
  dataSchema: S,
  signal?: AbortSignal,
): Promise<z.infer<S>> {
  const envelope = await apiRequest(GRAPHQL_PATH, {
    method: 'POST',
    body: { query, variables },
    schema: envelopeSchema,
    safeRead: true,
    auth: 'session',
    signal,
  });
  const first = envelope.errors?.[0];
  if (first) {
    const code = first.extensions?.code ?? 'GRAPHQL_ERROR';
    const mapped = CODE_STATUS[code] ?? { status: 500, messageKey: 'server' as const };
    if (mapped.status === 401) handleUnauthorized();
    throw new ApiError({ status: mapped.status, code, messageKey: mapped.messageKey });
  }
  return parseResponse(dataSchema, envelope.data, { path: GRAPHQL_PATH });
}
