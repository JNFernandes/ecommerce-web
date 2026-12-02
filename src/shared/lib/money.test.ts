import { describe, expect, it } from 'vitest';
import {
  formatAmount,
  formatMoney,
  fromMinorUnits,
  isSupportedCurrency,
  minorUnits,
  sameMoney,
} from './money';

/** The reader's decimal and grouping separators, so the test holds in any locale. */
const parts = new Intl.NumberFormat(undefined).formatToParts(1234.5);
const decimal = parts.find((p) => p.type === 'decimal')?.value ?? '.';
const group = parts.find((p) => p.type === 'group')?.value ?? ',';

/** Turns the no-break spaces `Intl` puts around currency symbols into plain spaces. */
const plain = (text: string): string => text.replace(/\s/g, ' ');

describe('formatAmount', () => {
  it('should_show_two_decimals', () => {
    expect(formatAmount(39.98)).toBe(`39${decimal}98`);
    expect(formatAmount(5)).toBe(`5${decimal}00`);
  });

  it('should_round_to_two_decimals', () => {
    expect(formatAmount(19.999)).toBe(`20${decimal}00`);
  });

  it('should_group_thousands_without_a_currency_symbol', () => {
    expect(formatAmount(1234.5)).toBe(`1${group}234${decimal}50`);
  });
});

describe('formatMoney', () => {
  it('should_format_euros_in_english', () => {
    expect(formatMoney({ amount: 1234.5, currency: 'EUR' }, 'en-US')).toBe('€1,234.50');
  });

  it('should_format_euros_in_portuguese', () => {
    expect(plain(formatMoney({ amount: 1234.5, currency: 'EUR' }, 'pt-PT'))).toBe('1234,50 €');
  });

  it('should_show_no_decimals_for_a_zero_decimal_currency', () => {
    expect(formatMoney({ amount: 1500, currency: 'JPY' }, 'en-US')).toBe('¥1,500');
  });

  it('should_use_the_reader_locale_by_default', () => {
    const money = { amount: 19.99, currency: 'EUR' };
    expect(formatMoney(money)).toBe(
      new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' }).format(19.99),
    );
  });
});

describe('minorUnits', () => {
  it('should_round_without_float_drift', () => {
    expect(minorUnits({ amount: 19.99, currency: 'EUR' })).toBe(1999);
    expect(minorUnits({ amount: 0.1 + 0.2, currency: 'EUR' })).toBe(30);
    expect(minorUnits({ amount: 89.9, currency: 'EUR' })).toBe(8990);
  });

  it('should_use_the_currency_fraction_digits', () => {
    expect(minorUnits({ amount: 1500, currency: 'JPY' })).toBe(1500);
    expect(minorUnits({ amount: 1.234, currency: 'BHD' })).toBe(1234);
  });

  it('should_round_back_to_money', () => {
    expect(fromMinorUnits(5997, 'EUR')).toEqual({ amount: 59.97, currency: 'EUR' });
    expect(fromMinorUnits(1500, 'JPY')).toEqual({ amount: 1500, currency: 'JPY' });
  });
});

describe('isSupportedCurrency', () => {
  it.each(['EUR', 'USD', 'JPY'])('should_accept_%s', (code) => {
    expect(isSupportedCurrency(code)).toBe(true);
  });

  it.each([
    ['an unknown code', 'XYZ'],
    ['lower case', 'eur'],
    ['an empty code', ''],
    ['a long code', 'EURO'],
  ])('should_reject_%s', (_label, code) => {
    expect(isSupportedCurrency(code)).toBe(false);
  });
});

describe('sameMoney', () => {
  it('should_compare_by_minor_units_and_currency', () => {
    const price = { amount: 19.99, currency: 'EUR' };
    expect(sameMoney(price, { amount: 19.99, currency: 'EUR' })).toBe(true);
    expect(sameMoney(price, { amount: 19.99, currency: 'USD' })).toBe(false);
    expect(sameMoney(price, { amount: 20, currency: 'EUR' })).toBe(false);
  });

  it('should_treat_two_missing_prices_as_the_same', () => {
    expect(sameMoney(null, null)).toBe(true);
    expect(sameMoney(null, { amount: 1, currency: 'EUR' })).toBe(false);
    expect(sameMoney({ amount: 1, currency: 'EUR' }, null)).toBe(false);
  });
});
