import { documentTitle } from '@/shared/lib/brand';

export interface PageTitleProps {
  /** The page name, with its item part once known (e.g. "Order 2EF4C203"). Sentence case. */
  readonly page: string;
}

/**
 * Sets the document title to "{page} | Parcel". Renders React 19's hoisted `<title>`, so the last
 * one rendered wins and it is removed on unmount. The only `<title>` allowed (lint-enforced).
 */
export function PageTitle({ page }: PageTitleProps) {
  return <title>{documentTitle(page)}</title>;
}
