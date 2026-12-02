import { Link } from 'react-router';
import { Alert } from '@/shared/ui/Alert';
import type { CartNotice } from '../hooks/useCart';

export interface CartNoticesProps {
  readonly notices: readonly CartNotice[];
  readonly onDismiss: (id: string) => void;
  /** A placement was abandoned mid-request: warn before the customer orders again. */
  readonly unconfirmedOrder?: boolean;
  readonly onDismissUnconfirmedOrder?: () => void;
}

/**
 * What changed in the cart (contracts/ui.md "Notices"): the warning that the last order may or may
 * not exist (with a link to Orders), then one dismissible `info` alert per change the stock check
 * made. The page announces the changes once in its live region.
 */
export function CartNotices({
  notices,
  onDismiss,
  unconfirmedOrder = false,
  onDismissUnconfirmedOrder,
}: CartNoticesProps) {
  if (notices.length === 0 && !unconfirmedOrder) return null;
  return (
    <ul aria-label="Changes to your cart" className="flex flex-col gap-3">
      {unconfirmedOrder ? (
        <li>
          <Alert
            tone="info"
            title="We couldn't confirm whether your last order was placed. Check Orders before trying again so you don't order twice."
            onDismiss={onDismissUnconfirmedOrder}
          >
            <Link to="/orders" className="font-semibold underline underline-offset-4">
              Check Orders
            </Link>
          </Alert>
        </li>
      ) : null}
      {notices.map((notice) => (
        <li key={notice.id}>
          <Alert
            tone="info"
            title={notice.text}
            onDismiss={() => {
              onDismiss(notice.id);
            }}
          />
        </li>
      ))}
    </ul>
  );
}
