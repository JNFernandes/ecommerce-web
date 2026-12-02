import { Link } from 'react-router';
import { Button } from '@/shared/ui/Button';
import { BUTTON_VARIANTS, buttonBase } from '@/shared/ui/buttonStyles';
import { EmptyState } from '@/shared/ui/EmptyState';

export type NotificationsEmptyProps =
  | { readonly variant?: 'empty' }
  | {
      readonly variant: 'filtered';
      /** More notifications can be loaded (they may hold order updates). */
      readonly hasMore: boolean;
      readonly isLoadingMore: boolean;
      readonly onLoadMore: () => void;
      /** Switches the filter to All. */
      readonly onShowAll: () => void;
    };

/**
 * The empty feed (contracts/ui.md, FR-023): what the page is for, and the shop. Filtered to order
 * updates with none among the loaded notifications, it says so (the filter applies only to what is
 * loaded) and offers "Load more" while more exist and "Show all notifications".
 */
export function NotificationsEmpty(props: NotificationsEmptyProps) {
  if (props.variant === 'filtered') {
    return (
      <EmptyState
        title="No order updates in the notifications loaded so far."
        description="Order updates are received, confirmed and cancelled orders."
        action={
          <div className="flex flex-wrap gap-3">
            {props.hasMore ? (
              <Button variant="outline" aria-busy={props.isLoadingMore} onClick={props.onLoadMore}>
                Load more
              </Button>
            ) : null}
            <Button variant="primary" onClick={props.onShowAll}>
              Show all notifications
            </Button>
          </div>
        }
      />
    );
  }
  return (
    <EmptyState
      title="No notifications yet"
      description="Updates about your orders appear here."
      action={
        <Link to="/" className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}>
          Go to the shop
        </Link>
      }
    />
  );
}
