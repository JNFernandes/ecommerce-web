import { useEffect, useRef } from 'react';
import type { ApiError } from '@/shared/api/errors';
import type { OrderSummary } from '@/shared/api/services/orders';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import type { OrdersTab } from '../lib/tabs';
import { OrderRow } from './OrderRow';

export interface OrderListProps {
  readonly rows: readonly OrderSummary[];
  readonly fromTab: OrdersTab;
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly onLoadMore: () => void;
  readonly nextPageError: ApiError | null;
  readonly onRetryNextPage: () => void;
  /** The row whose link takes focus (the first one "Load more" added). */
  readonly focusOrderId: string | null;
}

/**
 * The list of orders with "Load more" (research R11): the button is busy while a page loads, and
 * focus then moves to the first new row's link. A failed page shows an inline error with retry
 * under the rows already shown.
 */
export function OrderList({
  rows,
  fromTab,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  nextPageError,
  onRetryNextPage,
  focusOrderId,
}: OrderListProps) {
  const links = useRef(new Map<string, HTMLAnchorElement>());
  useEffect(() => {
    if (focusOrderId !== null) links.current.get(focusOrderId)?.focus();
  }, [focusOrderId]);

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3">
        {rows.map((order) => (
          <OrderRow
            key={order.orderId}
            order={order}
            fromTab={fromTab}
            linkRef={(element) => {
              if (element) links.current.set(order.orderId, element);
              else links.current.delete(order.orderId);
            }}
          />
        ))}
      </ul>
      {nextPageError ? (
        <Alert tone="danger" title="We couldn't load more orders">
          <div className="flex flex-col items-start gap-2">
            {nextPageError.requestId ? (
              <p>
                Reference: <code className="font-sans select-all">{nextPageError.requestId}</code>
              </p>
            ) : null}
            <Button variant="outline" onClick={onRetryNextPage}>
              Try again
            </Button>
          </div>
        </Alert>
      ) : hasNextPage ? (
        <Button
          variant="outline"
          className="self-center"
          aria-busy={isFetchingNextPage}
          onClick={onLoadMore}
        >
          Load more orders
        </Button>
      ) : null}
    </div>
  );
}
