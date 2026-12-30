import type { Event, Expense, Payment, ReceiptBreakdown, ReceiptItem } from './types';
import { normalizeCurrency } from './currency';
import { generateId } from './generateId';
import { roundCents } from './money';

export interface ExportData {
  version: number;
  event: Event;
}

function sanitizeReceiptBreakdown(raw: unknown): ReceiptBreakdown | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const rec = raw as Record<string, unknown>;
  if (!Array.isArray(rec.items)) return undefined;

  const items: ReceiptItem[] = [];
  for (const entry of rec.items) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    if (typeof item.amount !== 'number' || !Number.isFinite(item.amount)) continue;
    const id = typeof item.id === 'string' && item.id.trim() !== '' ? item.id : generateId();
    const name = typeof item.name === 'string' ? item.name : '';
    const assignedTo = Array.isArray(item.assignedTo)
      ? item.assignedTo.filter((userId): userId is string => typeof userId === 'string')
      : [];
    items.push({
      id,
      name,
      amount: roundCents(item.amount),
      assignedTo,
    });
  }

  const tax =
    typeof rec.tax === 'number' && Number.isFinite(rec.tax)
      ? roundCents(Math.max(0, rec.tax))
      : 0;
  const receiptTotal =
    typeof rec.receiptTotal === 'number' && Number.isFinite(rec.receiptTotal)
      ? roundCents(rec.receiptTotal)
      : roundCents(items.reduce((sum, i) => sum + i.amount, 0) + tax);
  const taxSplitMode = rec.taxSplitMode === 'equal' ? 'equal' : 'proportional';
  const scannedTotal =
    typeof rec.scannedTotal === 'number' && Number.isFinite(rec.scannedTotal)
      ? roundCents(rec.scannedTotal)
      : undefined;

  return {
    items,
    tax,
    taxSplitMode,
    receiptTotal,
    ...(scannedTotal !== undefined ? { scannedTotal } : {}),
  };
}

function sanitizeExpense(expense: Expense): Expense {
  const next: Expense = { ...expense };

  if ('currency' in next) {
    const currency = normalizeCurrency(next.currency);
    if (currency) {
      next.currency = currency;
    } else {
      delete next.currency;
    }
  }

  if ('receiptBreakdown' in next && next.receiptBreakdown !== undefined) {
    const sanitized = sanitizeReceiptBreakdown(next.receiptBreakdown);
    if (sanitized) {
      next.receiptBreakdown = sanitized;
    } else {
      delete next.receiptBreakdown;
    }
  }

  return next;
}

function sanitizePayment(payment: Payment): Payment {
  const next: Payment = { ...payment };
  if ('currency' in next) {
    const currency = normalizeCurrency(next.currency);
    if (currency) {
      next.currency = currency;
    } else {
      delete next.currency;
    }
  }
  return next;
}

export class EventExportService {
  export(event: Event): void {
    const exportData: ExportData = { version: 1, event };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${event.name.replace(/[^a-zA-Z0-9]/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async import(file: File): Promise<Event> {
    const text = await file.text();
    const data = JSON.parse(text);
    if (
      !data ||
      !data.event ||
      !data.event.name ||
      !Array.isArray(data.event.participants) ||
      !Array.isArray(data.event.expenses)
    ) {
      throw new Error('Invalid file format');
    }
    const defaultCurrency = normalizeCurrency(data.event.defaultCurrency);
    const imported: Event = {
      ...data.event,
      id: generateId(),
      name: data.event.name,
      expenses: data.event.expenses.map((ex: Expense) => sanitizeExpense(ex)),
      payments: Array.isArray(data.event.payments)
        ? data.event.payments.map((payment: Payment) => sanitizePayment(payment))
        : [],
    };
    if (defaultCurrency) {
      imported.defaultCurrency = defaultCurrency;
    } else {
      delete imported.defaultCurrency;
    }
    return imported;
  }
}
