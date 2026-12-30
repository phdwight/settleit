import {
  COMMON_CURRENCIES,
  DEFAULT_CURRENCY,
  UNSPECIFIED_CURRENCY,
  formatAmount,
  getCurrencyInfo,
  getCurrencyKey,
  getEventCurrencyKeys,
  normalizeCurrency,
} from '@/lib/currency';
import type { Expense, Payment } from '@/lib/types';

function makeExpense(id: string, amount: number, currency?: string): Expense {
  return {
    id,
    description: id,
    amount,
    ...(currency !== undefined ? { currency } : {}),
    paidBy: [{ userId: 'u1', amount }],
    splitType: 'equal',
    splits: [{ userId: 'u1', amount }],
    createdAt: 1,
  };
}

function makePayment(id: string, amount: number, currency?: string): Payment {
  return {
    id,
    from: 'u2',
    to: 'u1',
    amount,
    ...(currency !== undefined ? { currency } : {}),
    createdAt: 2,
  };
}

describe('currency helpers', () => {
  it('exposes PHP as default currency with PHP and USD leading COMMON_CURRENCIES', () => {
    expect(DEFAULT_CURRENCY).toBe('PHP');
    expect(COMMON_CURRENCIES[0].code).toBe('PHP');
    expect(COMMON_CURRENCIES[1].code).toBe('USD');
  });

  it('normalizes valid 3-letter ISO codes and rejects invalid inputs', () => {
    expect(normalizeCurrency('php')).toBe('PHP');
    expect(normalizeCurrency('  usd  ')).toBe('USD');
    expect(normalizeCurrency('AED')).toBe('AED');
    expect(normalizeCurrency('')).toBeUndefined();
    expect(normalizeCurrency('US')).toBeUndefined();
    expect(normalizeCurrency('USDD')).toBeUndefined();
    expect(normalizeCurrency('12A')).toBeUndefined();
    expect(normalizeCurrency('₱')).toBeUndefined();
    expect(normalizeCurrency(null)).toBeUndefined();
    expect(normalizeCurrency(123)).toBeUndefined();
  });

  it('maps unknown/empty currencies to UNSPECIFIED_CURRENCY key', () => {
    expect(getCurrencyKey('eur')).toBe('EUR');
    expect(getCurrencyKey(undefined)).toBe(UNSPECIFIED_CURRENCY);
    expect(getCurrencyKey('invalid')).toBe(UNSPECIFIED_CURRENCY);
  });

  it('returns metadata for known currencies and undefined for custom codes', () => {
    expect(getCurrencyInfo('php')).toEqual({
      code: 'PHP',
      symbol: '₱',
      name: 'Philippine Peso',
    });
    expect(getCurrencyInfo('AED')).toBeUndefined();
    expect(getCurrencyInfo(undefined)).toBeUndefined();
  });

  it('formats amounts cleanly across symbols, spaced codes, custom codes, negatives, and legacy untagged values', () => {
    expect(formatAmount(980.36)).toBe('980.36');
    expect(formatAmount(-5)).toBe('-5.00');
    expect(formatAmount(-0)).toBe('0.00');
    expect(formatAmount(-0, 'USD')).toBe('$0.00');
    expect(formatAmount(Number.NaN, 'PHP')).toBe('₱0.00');
    expect(formatAmount(980.36, 'php')).toBe('₱980.36');
    expect(formatAmount(-12.5, 'USD')).toBe('-$12.50');
    expect(formatAmount(40, 'MYR')).toBe('RM 40.00');
    expect(formatAmount(50000, 'IDR')).toBe('Rp 50000.00');
    expect(formatAmount(18.2, 'CHF')).toBe('CHF 18.20');
    expect(formatAmount(-9.9, 'AED')).toBe('-AED 9.90');
  });

  it('orders event currency keys with defaultCurrency first, secondary codes in order of appearance, and unspecified last', () => {
    expect(getEventCurrencyKeys([], [], 'PHP')).toEqual([]);

    const expenses = [
      makeExpense('e1', 100, undefined),
      makeExpense('e2', 20, 'USD'),
      makeExpense('e3', 50, 'JPY'),
      makeExpense('e4', 500, 'PHP'),
      makeExpense('e5', 10, 'usd'),
    ];
    const payments = [
      makePayment('p1', 15, 'EUR'),
    ];

    expect(getEventCurrencyKeys(expenses, payments, 'PHP')).toEqual([
      'PHP',
      'USD',
      'JPY',
      'EUR',
      UNSPECIFIED_CURRENCY,
    ]);
    expect(getEventCurrencyKeys(expenses, payments)).toEqual([
      'USD',
      'JPY',
      'PHP',
      'EUR',
      UNSPECIFIED_CURRENCY,
    ]);
  });
});
