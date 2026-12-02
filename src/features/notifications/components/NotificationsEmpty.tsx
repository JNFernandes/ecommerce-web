import { Link } from 'react-router';
import { BUTTON_VARIANTS, buttonBase } from '@/shared/ui/buttonStyles';
import { EmptyState } from '@/shared/ui/EmptyState';

/** The empty feed (contracts/ui.md, FR-023): what the page is for, and the shop. */
export function NotificationsEmpty() {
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
