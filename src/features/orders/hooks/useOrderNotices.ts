import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '@/shared/api/errors';
import type { OrderDetail } from '@/shared/api/services/orders';
import { listNotifications } from '@/shared/api/services/notifications';
import { logger } from '@/shared/lib/logger';
import {
  cancellationOutcome,
  deriveOrderNotices,
  type CancellationOutcome,
  type OrderNotices,
} from '@/shared/lib/orders';
import { useSession } from '@/shared/store/session';
import { ordersKeys } from '../ordersKeys';

/** How many notifications one read asks for (an order has a handful). */
export const ORDER_NOTICES_LIMIT = 20;
/** After an order turned cancelled on screen: checks again this often for an explanation… */
export const EXPLANATION_RECHECK_MS = 5_000;
/** …at most this many times. */
export const EXPLANATION_RECHECKS = 3;

export interface UseOrderNoticesResult {
  /** Why a cancelled order was cancelled; `null` for any other status. */
  readonly outcome: CancellationOutcome | null;
  /** When the payment was refunded (a timeline step), else `null`. */
  readonly refundedAt: string | null;
}

const NO_NOTICES: OrderNotices = { explanation: null, refundedAt: null };

/**
 * The assistant's explanation and the refund time of a cancelled order (research R8, FR-012 to
 * FR-017), from one Notifications read filtered to the customer and the order. The read runs only
 * for a `CANCELLED` order; when the order turned cancelled while shown, it is repeated every 5 s,
 * at most 3 times, until an explanation arrives. A failed read never shows an error: the outcome
 * falls back to the reason or the plain message and only the status and code are logged.
 */
export function useOrderNotices(order: OrderDetail | null): UseOrderNoticesResult {
  const { profile } = useSession();
  const customerId = profile?.customerId ?? null;
  const orderId = order?.orderId ?? '';
  const cancelled = order?.status === 'CANCELLED';

  // The order was seen undecided before it was cancelled (derived state, adjusted while rendering).
  const [undecidedSeen, setUndecidedSeen] = useState<string | null>(null);
  if (order !== null && !cancelled && undecidedSeen !== orderId) setUndecidedSeen(orderId);
  const turnedCancelled = cancelled && undecidedSeen === orderId;

  const query = useQuery({
    queryKey: ordersKeys.orderNotifications(orderId),
    queryFn: async ({ signal }): Promise<OrderNotices> => {
      const owner = customerId ?? '';
      try {
        const page = await listNotifications(
          { customerId: owner, orderId, limit: ORDER_NOTICES_LIMIT },
          { signal },
        );
        return deriveOrderNotices(page.items, { customerId: owner, orderId });
      } catch (error) {
        if (signal.aborted) throw error;
        const failure = error instanceof ApiError ? error : null;
        logger.warn('order notifications read failed', {
          status: failure?.status ?? 0,
          code: failure?.code ?? 'UNKNOWN',
        });
        return NO_NOTICES;
      }
    },
    enabled: cancelled && customerId !== null,
    staleTime: 60_000,
    refetchInterval: (current) => {
      const { data, dataUpdateCount } = current.state;
      if (!turnedCancelled || data?.explanation) return false;
      return dataUpdateCount <= EXPLANATION_RECHECKS ? EXPLANATION_RECHECK_MS : false;
    },
    refetchIntervalInBackground: false,
  });

  if (order === null || !cancelled) return { outcome: null, refundedAt: null };
  const notices = query.data ?? NO_NOTICES;
  return {
    outcome: cancellationOutcome(order, notices.explanation),
    refundedAt: notices.refundedAt,
  };
}
