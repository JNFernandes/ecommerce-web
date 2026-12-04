/** The Overview's orders summary over the newest page (data-model "StatusCounts", research R13). */
export interface StatusCounts {
  readonly pending: number;
  readonly confirmed: number;
  readonly cancelled: number;
  /** Rows whose status this app does not know (shown as "Other"). */
  readonly other: number;
  /** How many rows were counted (at most one page). */
  readonly sampleSize: number;
  /** The service's count of every order, not only the ones counted. */
  readonly totalCount: number;
}

/** Counts `rows` by status; anything other than the three documented statuses is `other`. */
export function countByStatus(
  rows: readonly { readonly status: string }[],
  totalCount: number,
): StatusCounts {
  let pending = 0;
  let confirmed = 0;
  let cancelled = 0;
  for (const { status } of rows) {
    if (status === 'PENDING') pending += 1;
    else if (status === 'CONFIRMED') confirmed += 1;
    else if (status === 'CANCELLED') cancelled += 1;
  }
  const other = rows.length - pending - confirmed - cancelled;
  return { pending, confirmed, cancelled, other, sampleSize: rows.length, totalCount };
}
