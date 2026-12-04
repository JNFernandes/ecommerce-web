import { describe, expect, it } from 'vitest';
import { countByStatus } from './statusCounts';

const rows = (...statuses: string[]) => statuses.map((status) => ({ status }));

describe('countByStatus', () => {
  it('should_count_each_documented_status_and_keep_the_service_total', () => {
    expect(
      countByStatus(rows('PENDING', 'CONFIRMED', 'CONFIRMED', 'CANCELLED', 'CONFIRMED'), 132),
    ).toEqual({ pending: 1, confirmed: 3, cancelled: 1, other: 0, sampleSize: 5, totalCount: 132 });
  });

  it('should_count_unknown_statuses_as_other', () => {
    expect(countByStatus(rows('ON_HOLD', 'PENDING', 'refunded', 'constructor'), 4)).toEqual({
      pending: 1,
      confirmed: 0,
      cancelled: 0,
      other: 3,
      sampleSize: 4,
      totalCount: 4,
    });
  });

  it('should_give_all_zeros_for_no_rows', () => {
    expect(countByStatus([], 0)).toEqual({
      pending: 0,
      confirmed: 0,
      cancelled: 0,
      other: 0,
      sampleSize: 0,
      totalCount: 0,
    });
  });
});
