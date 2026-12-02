import { useQuery, useQueryClient, type Query } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useLocation } from 'react-router';
import { z } from 'zod';
import { ApiError } from '@/shared/api/errors';
import { getOrder, isMalformedOrderIdError, type PlacedOrder } from '@/shared/api/services/orders';
import { pendingPollDelay } from '@/shared/lib/polling';
import { checkoutKeys } from '../checkoutKeys';

/** How long an order may be missing from the read model before the screen says "not found". */
export const RECORDING_WINDOW_MS = 60_000;

export type PlacedOrderState = 'loading' | 'recording' | 'order' | 'notFound' | 'error';

export interface UsePlacedOrderResult {
  readonly state: PlacedOrderState;
  /** The order, in the `order` state. */
  readonly order: PlacedOrder | null;
  /** The placement just happened in this tab (navigation state; lost on reload). */
  readonly justPlaced: boolean;
  /** The currency the cart estimated in (navigation state), or `null`. */
  readonly currency: string | null;
  readonly error: ApiError | null;
  readonly retry: () => void;
  /** Text for the page's polite live region: "Order status: {word}" after a change. */
  readonly announcement: string;
}

const STATUS_WORDS: Readonly<Record<string, string>> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  CANCELLED: 'Cancelled',
};

function statusWord(status: string): string {
  return Object.hasOwn(STATUS_WORDS, status) ? (STATUS_WORDS[status] ?? 'Unknown') : 'Unknown';
}

const navigationStateSchema = z.object({
  justPlaced: z.literal(true),
  currency: z.string().nullable().catch(null),
});

/** Reads `{ justPlaced, currency }` from the navigation state; anything else means neither. */
function readNavigationState(state: unknown): { justPlaced: boolean; currency: string | null } {
  const parsed = navigationStateSchema.safeParse(state);
  return parsed.success
    ? { justPlaced: true, currency: parsed.data.currency }
    : { justPlaced: false, currency: null };
}

const isUuid = (id: string): boolean => z.uuid().safeParse(id).success;

type OrderQuery = Query<PlacedOrder | null, Error, PlacedOrder | null>;

/** The read-model answer the screen is following: `null` while not projected, else the status. */
type Followed = { readonly status: string | null; readonly since: number; readonly count: number };

/**
 * The "Order placed" screen's view model (research R9, R10). It only reads: the order id must be
 * a UUID (otherwise `notFound` without a request), then the GraphQL `order` query runs and keeps
 * polling while the order is not projected yet (`recording`, for up to 60 s) or `PENDING`, every
 * 3 s for ten polls and then backing off (`pendingPollDelay`). The back-off restarts when the
 * status changes, and polling pauses while the tab is hidden.
 */
export function usePlacedOrder(orderId: string): UsePlacedOrderResult {
  const client = useQueryClient();
  const location = useLocation();
  const [navigation] = useState(() => readNavigationState(location.state));
  const valid = isUuid(orderId);
  const [followed, setFollowed] = useState<Followed | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const refetchInterval = useCallback(
    (query: OrderQuery): number | false => {
      const { data, dataUpdatedAt, dataUpdateCount } = query.state;
      if (data === undefined) return false;
      const status = data === null ? null : data.status;
      // Until the render catches up with a new status, count from this answer.
      const base = followed?.status === status ? followed : null;
      if (status === null) {
        const since = base?.since ?? dataUpdatedAt;
        if (dataUpdatedAt - since >= RECORDING_WINDOW_MS) return false;
      } else if (status !== 'PENDING') {
        return false;
      }
      return pendingPollDelay(dataUpdateCount - (base?.count ?? dataUpdateCount));
    },
    [followed],
  );

  const query = useQuery({
    queryKey: checkoutKeys.placedOrder(orderId),
    queryFn: ({ signal }) => getOrder(orderId, { signal }),
    enabled: valid,
    staleTime: 0,
    refetchInterval,
    refetchIntervalInBackground: false,
  });

  // Follow the status as derived state (adjusted while rendering, React's documented pattern).
  const { data, dataUpdatedAt } = query;
  if (data !== undefined) {
    const status = data === null ? null : data.status;
    if (followed?.status !== status) {
      const dataUpdateCount =
        client.getQueryState(checkoutKeys.placedOrder(orderId))?.dataUpdateCount ?? 0;
      if (followed !== null && status !== null) {
        setAnnouncement(`Order status: ${statusWord(status)}`);
      }
      setFollowed({ status, since: dataUpdatedAt, count: dataUpdateCount });
    }
  }

  const { refetch } = query;
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  const base = {
    order: null,
    justPlaced: navigation.justPlaced,
    currency: navigation.currency,
    error: null,
    retry,
    announcement,
  };
  if (!valid) return { ...base, state: 'notFound' };
  if (data === null) {
    const since = followed?.status === null ? followed.since : dataUpdatedAt;
    const expired = dataUpdatedAt - since >= RECORDING_WINDOW_MS;
    return { ...base, state: expired ? 'notFound' : 'recording' };
  }
  if (data) return { ...base, state: 'order', order: data };
  if (query.isError) {
    if (isMalformedOrderIdError(query.error)) return { ...base, state: 'notFound' };
    const error =
      query.error instanceof ApiError
        ? query.error
        : new ApiError({ status: 0, code: 'UNKNOWN', messageKey: 'server' });
    return { ...base, state: 'error', error };
  }
  return { ...base, state: 'loading' };
}
