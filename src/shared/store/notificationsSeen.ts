import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import type { SeenMarkerView } from '@/shared/lib/notifications';

/**
 * What the session has seen of its notifications (specs/005-notifications research R5, FR-013).
 * Notifications keeps no read state (A-20), so "new" is decided from this marker and the
 * platform's `createdAt`. Memory only: never browser storage, never notification text (ids and one
 * timestamp). `app/sessionWiring` resets it on every session start and end, and a marker belongs to
 * one `userId`: another owner sees an empty marker, and writing as another owner starts over.
 */
interface SeenState {
  readonly ownerId: string | null;
  readonly marker: SeenMarkerView;
}

const EMPTY: SeenMarkerView = Object.freeze({
  watermark: null,
  watermarkIds: new Set<string>(),
  openedIds: new Set<string>(),
});

const seenStore = createStore<SeenState>()(() => ({ ownerId: null, marker: EMPTY }));

const markerOf = (state: SeenState, ownerId: string | null): SeenMarkerView =>
  ownerId !== null && state.ownerId === ownerId ? state.marker : EMPTY;

/** The marker of `ownerId` (the session's `userId`), empty for anyone else. */
export function getSeenMarker(ownerId: string | null): SeenMarkerView {
  return markerOf(seenStore.getState(), ownerId);
}

/** The marker of `ownerId`, re-rendering when it changes. */
export function useSeenMarker(ownerId: string | null): SeenMarkerView {
  return useStore(seenStore, (state) => markerOf(state, ownerId));
}

function update(ownerId: string, next: (marker: SeenMarkerView) => SeenMarkerView): void {
  const current = getSeenMarker(ownerId);
  const marker = next(current);
  if (marker !== current || seenStore.getState().ownerId !== ownerId) {
    seenStore.setState({ ownerId, marker });
  }
}

/**
 * The feed showed `items`: the watermark moves to their newest `createdAt` (never backwards), and
 * the ids recorded at exactly the watermark are kept so equal times are neither hidden nor
 * repeated. Items with an unparsable time are ignored.
 */
export function markFeedSeen(
  ownerId: string,
  items: readonly { readonly id: string; readonly createdAt: string }[],
): void {
  update(ownerId, (marker) => {
    const timed = items
      .map((item) => ({ id: item.id, iso: item.createdAt, time: Date.parse(item.createdAt) }))
      .filter((item) => !Number.isNaN(item.time));
    if (timed.length === 0) return marker;
    const newest = timed.reduce((a, b) => (b.time > a.time ? b : a));
    const current = marker.watermark === null ? null : Date.parse(marker.watermark);
    const idsAt = (time: number) => timed.filter((item) => item.time === time).map((i) => i.id);
    if (current === null || newest.time > current) {
      return { ...marker, watermark: newest.iso, watermarkIds: new Set(idsAt(newest.time)) };
    }
    const added = idsAt(current).filter((id) => !marker.watermarkIds.has(id));
    if (added.length === 0) return marker;
    return { ...marker, watermarkIds: new Set([...marker.watermarkIds, ...added]) };
  });
}

/** The customer opened notification `id` in the detail: it is no longer new. */
export function markOpened(ownerId: string, id: string): void {
  update(ownerId, (marker) =>
    marker.openedIds.has(id)
      ? marker
      : { ...marker, openedIds: new Set([...marker.openedIds, id]) },
  );
}

/** Forgets everything (every session start and end). */
export function resetSeenMarker(): void {
  seenStore.setState({ ownerId: null, marker: EMPTY });
}
