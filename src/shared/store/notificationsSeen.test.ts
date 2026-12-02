import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getSeenMarker,
  markFeedSeen,
  markOpened,
  resetSeenMarker,
  useSeenMarker,
} from './notificationsSeen';

const OWNER = 'user-fake-1';
const OTHER = 'user-fake-2';
const T1 = '2026-12-02T10:00:00.000Z';
const T2 = '2026-12-02T11:00:00.000Z';
const T3 = '2026-12-02T12:00:00.000Z';

const at = (id: string, createdAt: string) => ({ id, createdAt });

afterEach(() => {
  resetSeenMarker();
  vi.restoreAllMocks();
});

describe('notificationsSeen', () => {
  it('should_start_empty', () => {
    const marker = getSeenMarker(OWNER);
    expect(marker.watermark).toBeNull();
    expect([...marker.watermarkIds]).toEqual([]);
    expect([...marker.openedIds]).toEqual([]);
  });

  it('should_move_the_watermark_to_the_newest_time_and_record_the_ids_at_it', () => {
    markFeedSeen(OWNER, [at('c', T3), at('b', T2), at('d', T3), at('a', T1)]);
    const marker = getSeenMarker(OWNER);
    expect(marker.watermark).toBe(T3);
    expect([...marker.watermarkIds].sort()).toEqual(['c', 'd']);
  });

  it('should_never_move_the_watermark_back', () => {
    markFeedSeen(OWNER, [at('c', T3)]);
    markFeedSeen(OWNER, [at('a', T1), at('b', T2)]);
    const marker = getSeenMarker(OWNER);
    expect(marker.watermark).toBe(T3);
    expect([...marker.watermarkIds]).toEqual(['c']);
  });

  it('should_add_items_at_the_same_time_to_the_watermark_ids', () => {
    markFeedSeen(OWNER, [at('c', T3)]);
    markFeedSeen(OWNER, [at('d', T3)]);
    expect([...getSeenMarker(OWNER).watermarkIds].sort()).toEqual(['c', 'd']);
  });

  it('should_replace_the_watermark_ids_when_the_watermark_moves_forward', () => {
    markFeedSeen(OWNER, [at('b', T2)]);
    markFeedSeen(OWNER, [at('c', T3)]);
    expect([...getSeenMarker(OWNER).watermarkIds]).toEqual(['c']);
  });

  it('should_ignore_items_with_an_unparsable_time', () => {
    markFeedSeen(OWNER, [at('x', 'not-a-date'), at('b', T2)]);
    expect(getSeenMarker(OWNER).watermark).toBe(T2);
    markFeedSeen(OWNER, [at('y', '')]);
    expect(getSeenMarker(OWNER).watermark).toBe(T2);
  });

  it('should_keep_the_watermark_null_when_no_item_has_a_usable_time', () => {
    markFeedSeen(OWNER, [at('x', 'not-a-date')]);
    expect(getSeenMarker(OWNER).watermark).toBeNull();
  });

  it('should_record_opened_ids', () => {
    markOpened(OWNER, 'a');
    markOpened(OWNER, 'b');
    markOpened(OWNER, 'a');
    expect([...getSeenMarker(OWNER).openedIds].sort()).toEqual(['a', 'b']);
  });

  it('should_show_an_empty_marker_to_another_owner', () => {
    markFeedSeen(OWNER, [at('c', T3)]);
    markOpened(OWNER, 'a');
    const other = getSeenMarker(OTHER);
    expect(other.watermark).toBeNull();
    expect(other.openedIds.size).toBe(0);
    expect(getSeenMarker(null).watermark).toBeNull();
  });

  it('should_start_over_when_another_owner_writes', () => {
    markFeedSeen(OWNER, [at('c', T3)]);
    markOpened(OWNER, 'a');
    markOpened(OTHER, 'z');
    expect(getSeenMarker(OWNER).watermark).toBeNull();
    const other = getSeenMarker(OTHER);
    expect(other.watermark).toBeNull();
    expect([...other.openedIds]).toEqual(['z']);
  });

  it('should_forget_everything_on_reset', () => {
    markFeedSeen(OWNER, [at('c', T3)]);
    markOpened(OWNER, 'a');
    resetSeenMarker();
    const marker = getSeenMarker(OWNER);
    expect(marker.watermark).toBeNull();
    expect(marker.openedIds.size).toBe(0);
  });

  it('should_never_touch_browser_storage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    markFeedSeen(OWNER, [at('c', T3)]);
    markOpened(OWNER, 'a');
    resetSeenMarker();
    expect(setItem).not.toHaveBeenCalled();
    expect(getItem).not.toHaveBeenCalled();
  });

  it('should_re_render_subscribers_with_a_stable_marker', () => {
    const { result } = renderHook(() => useSeenMarker(OWNER));
    const empty = result.current;
    expect(empty.watermark).toBeNull();
    act(() => {
      markFeedSeen(OWNER, [at('c', T3)]);
    });
    expect(result.current.watermark).toBe(T3);
    const seen = result.current;
    act(() => {
      markFeedSeen(OWNER, [at('a', T1)]);
    });
    expect(result.current).toBe(seen);
  });

  it('should_give_subscribers_of_another_owner_the_empty_marker', () => {
    const { result } = renderHook(({ owner }) => useSeenMarker(owner), {
      initialProps: { owner: OTHER },
    });
    act(() => {
      markFeedSeen(OWNER, [at('c', T3)]);
    });
    expect(result.current.watermark).toBeNull();
  });
});
