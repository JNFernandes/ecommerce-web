/** The index React Router's browser history stores in each entry's state (0 = first entry). */
function historyIndex(state: unknown): number | null {
  if (typeof state !== 'object' || state === null || !('idx' in state)) return null;
  const { idx } = state;
  return typeof idx === 'number' ? idx : null;
}

/**
 * True when the router history has an earlier entry in this tab (`history.state.idx > 0`), so a
 * "Go back" button never leaves the app on a first-load deep link (specs/008 research R4). Read on
 * render: every navigation re-renders the page that asks.
 */
export function useCanGoBack(): boolean {
  const idx = historyIndex(window.history.state);
  return idx !== null && idx > 0;
}
