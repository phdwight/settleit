import { roundCents } from './money';
import type { Expense, Payment } from './types';

export const DEFAULT_CURRENCY = 'PHP';
export const UNSPECIFIED_CURRENCY = '';

export interface CurrencyOption {
  code: string;
  symbol: string;
  name: string;
}

export const COMMON_CURRENCIES: readonly CurrencyOption[] = [
  { code: 'PHP', symbol: '₱', name: 'Philippine Peso' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won' },
  { code: 'THB', symbol: '฿', name: 'Thai Baht' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar' },
  { code: 'TWD', symbol: 'NT$', name: 'New Taiwan Dollar' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit' },
  { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah' },
  { code: 'VND', symbol: '₫', name: 'Vietnamese Dong' },
  { code: 'CNY', symbol: 'CN¥', name: 'Chinese Yuan' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar' },
];

const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

export function normalizeCurrency(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const normalized = raw.trim().toUpperCase();
  return CURRENCY_CODE_PATTERN.test(normalized) ? normalized : undefined;
}

export function getCurrencyKey(raw: unknown): string {
  return normalizeCurrency(raw) ?? UNSPECIFIED_CURRENCY;
}

export function getCurrencyInfo(code: string | undefined): CurrencyOption | undefined {
  const normalized = normalizeCurrency(code);
  if (!normalized) return undefined;
  return COMMON_CURRENCIES.find(option => option.code === normalized);
}

export function formatAmount(amount: number, currency?: string): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? roundCents(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe).toFixed(2);
  const code = normalizeCurrency(currency);
  if (!code) return `${sign}${abs}`;

  const info = getCurrencyInfo(code);
  if (info) {
    return /[A-Za-z]$/.test(info.symbol)
      ? `${sign}${info.symbol} ${abs}`
      : `${sign}${info.symbol}${abs}`;
  }
  return `${sign}${code} ${abs}`;
}

export function getEventCurrencyKeys(
  expenses: Expense[],
  payments: Payment[] = [],
  defaultCurrency?: string
): string[] {
  const seen: string[] = [];
  const seenSet = new Set<string>();

  const record = (raw: unknown) => {
    const key = getCurrencyKey(raw);
    if (!seenSet.has(key)) {
      seenSet.add(key);
      seen.push(key);
    }
  };

  for (const expense of expenses) record(expense.currency);
  for (const payment of payments) record(payment.currency);

  if (seen.length === 0) return [];

  const normalizedDefault = normalizeCurrency(defaultCurrency);
  const ordered: string[] = [];

  if (normalizedDefault && seenSet.has(normalizedDefault)) {
    ordered.push(normalizedDefault);
  }
  for (const key of seen) {
    if (key !== UNSPECIFIED_CURRENCY && key !== normalizedDefault) {
      ordered.push(key);
    }
  }
  if (seenSet.has(UNSPECIFIED_CURRENCY)) {
    ordered.push(UNSPECIFIED_CURRENCY);
  }

  return ordered;
}
