import { Link } from 'react-router';
import { BUTTON_VARIANTS, buttonBase } from '@/shared/ui/buttonStyles';
import { EmptyState } from '@/shared/ui/EmptyState';
import type { OrdersTab } from '../lib/tabs';

const TITLES: Record<OrdersTab, string> = {
  all: 'No orders yet',
  active: 'No active orders',
  confirmed: 'No confirmed orders',
  cancelled: 'No cancelled orders',
};

/** The empty list of one tab (contracts/ui.md): the shop, and all orders from a filtered tab. */
export function OrdersEmpty({ tab }: { readonly tab: OrdersTab }) {
  return (
    <EmptyState
      title={TITLES[tab]}
      description="Orders you place will show up here with their live status."
      action={
        <div className="flex flex-wrap gap-3">
          {tab === 'all' ? null : (
            <Link to="/orders" className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}>
              Show all orders
            </Link>
          )}
          <Link
            to="/"
            className={`${buttonBase} ${tab === 'all' ? BUTTON_VARIANTS.primary : BUTTON_VARIANTS.outline}`}
          >
            Go to the shop
          </Link>
        </div>
      }
    />
  );
}
