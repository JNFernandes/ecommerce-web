import { shortOrderId } from '@/shared/lib/orders';
import { NOT_AVAILABLE } from '../lib/copy';

/** Classes shared by the admin tables: a header cell, a body cell and a number cell. */
export const tableClasses = 'w-full border-collapse text-left text-sm text-ink';
export const headClasses = 'bg-bone';
export const thClasses = 'px-3 py-2 font-semibold whitespace-nowrap';
export const tdClasses = 'border-t border-line px-3 py-2 align-middle';
export const numberClasses = 'text-right tabular-nums';

/**
 * An id shown short ("2EF4C203", first 8 characters, upper case) and read in full: the short text
 * is `aria-hidden`, the full id is visually hidden (research R15).
 */
export function ShortId({ id }: { readonly id: string }) {
  return (
    <>
      <span aria-hidden="true" className="font-medium">
        {shortOrderId(id)}
      </span>
      <span className="sr-only">{id}</span>
    </>
  );
}

/** A missing value: a dash read as "not available". */
export function NotAvailable() {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{NOT_AVAILABLE}</span>
    </>
  );
}
