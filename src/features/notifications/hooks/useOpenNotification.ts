import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { entryLinkId } from '../lib/entryLinkId';

/**
 * Opens a notification's detail from the feed (contracts/ui.md "Back"): first notes the entry on
 * the feed's own history entry (`replace`, keeping `?filter`), so Back returns focus to it through
 * `useRouteFocus`; then opens `/notifications/{encoded id}` marked as coming from the feed, so the
 * detail's "Back to notifications" goes back in history.
 */
export function useOpenNotification(): (id: string) => Promise<void> {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return useCallback(
    async (id: string) => {
      await navigate(
        { pathname, search },
        { replace: true, state: { focusTarget: entryLinkId(id) } },
      );
      await navigate(`/notifications/${encodeURIComponent(id)}`, { state: { fromFeed: true } });
    },
    [navigate, pathname, search],
  );
}
