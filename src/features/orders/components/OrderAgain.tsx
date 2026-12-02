import { Link } from 'react-router';
import type { OrderDetail } from '@/shared/api/services/orders';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { canOrderAgain, useOrderAgain, type OrderAgainResult } from '../hooks/useOrderAgain';

export interface OrderAgainProps {
  readonly order: OrderDetail;
}

/**
 * "Order again" (contracts/ui.md, FR-018): only for a decided order with items. The button is busy
 * while products are read; the result says, politely, how many units went into the cart and which
 * items could not be added. Nothing is ordered.
 */
export function OrderAgain({ order }: OrderAgainProps) {
  if (!canOrderAgain(order)) return null;
  return <OrderAgainAction order={order} />;
}

function OrderAgainAction({ order }: OrderAgainProps) {
  const { phase, result, run } = useOrderAgain(order);
  const running = phase === 'running';
  return (
    <div className="flex flex-col items-start gap-3">
      <Button variant="outline" aria-busy={running} disabled={running} onClick={run}>
        Order again
      </Button>
      {result ? <OrderAgainReport result={result} /> : null}
    </div>
  );
}

function OrderAgainReport({ result }: { readonly result: OrderAgainResult }) {
  const skipped = result.skipped.length > 0 ? `Couldn't add: ${result.skipped.join(', ')}` : null;
  if (result.added === 0) {
    return (
      <Alert tone="info" title="None of these products can be ordered right now">
        {skipped ? <p className="break-words">{skipped}</p> : null}
      </Alert>
    );
  }
  const units = result.added === 1 ? '1 item' : `${String(result.added)} items`;
  return (
    <Alert tone="info" title={`Added ${units} to your cart`}>
      <div className="flex flex-col items-start gap-1">
        <Link
          to="/cart"
          className="inline-flex min-h-11 items-center font-semibold text-spruce underline"
        >
          Go to your cart
        </Link>
        {skipped ? <p className="break-words">{skipped}</p> : null}
      </div>
    </Alert>
  );
}
