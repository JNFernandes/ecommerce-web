/**
 * Money in the storefront (specs/003-cart-checkout research R3). `amount` is in major units (the
 * catalog's `19.99`) and `currency` an ISO 4217 code `Intl.NumberFormat` supports. Amounts are
 * shown only through `formatMoney` (or `formatAmount` when no currency is known) and summed only in
 * minor units, never as floats.
 */
export interface Money {
  readonly amount: number;
  readonly currency: string;
}

const AMOUNT_FORMAT = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * An amount without a known currency, with two decimals in the reader's locale (assumption A-16:
 * the read model's `totalAmount` documents no currency). Never adds a currency symbol.
 */
export function formatAmount(amount: number): string {
  return AMOUNT_FORMAT.format(amount);
}

/**
 * The single currency formatter: `money` in the reader's locale (or `locale`), with the currency's
 * own symbol and number of decimals.
 */
export function formatMoney(money: Money, locale?: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: money.currency }).format(
    money.amount,
  );
}

let supported: ReadonlySet<string> | null = null;

/** True for an upper-case ISO 4217 code that `Intl.NumberFormat` knows. */
export function isSupportedCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  supported ??= new Set(Intl.supportedValuesOf('currency'));
  return supported.has(code);
}

const digitsCache = new Map<string, number>();

/** The currency's number of decimals (2 for EUR, 0 for JPY, 3 for BHD). */
function fractionDigits(currency: string): number {
  let digits = digitsCache.get(currency);
  if (digits === undefined) {
    digits =
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2;
    digitsCache.set(currency, digits);
  }
  return digits;
}

/** `money` as a whole number of the currency's minor units (`19.99 EUR` → `1999`). */
export function minorUnits(money: Money): number {
  return Math.round(money.amount * 10 ** fractionDigits(money.currency));
}

/** The inverse of `minorUnits`. */
export function fromMinorUnits(units: number, currency: string): Money {
  return { amount: units / 10 ** fractionDigits(currency), currency };
}

/** True when both are missing, or both have the same currency and minor units. */
export function sameMoney(a: Money | null, b: Money | null): boolean {
  if (a === null || b === null) return a === b;
  return a.currency === b.currency && minorUnits(a) === minorUnits(b);
}
