/** Product name: wordmark and title suffix. The only place the brand is spelled. */
export const BRAND = 'Parcel';

/** "{page} | Parcel": the document title for a page (with its item part, when known). */
export function documentTitle(page: string): string {
  return `${page} | ${BRAND}`;
}
