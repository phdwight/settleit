import type {
  Event,
  Expense,
  Payment,
  ReceiptBreakdown,
  ReceiptItem,
  SplitType,
  User,
} from './types';
import { normalizeCurrency } from './currency';
import { generateId } from './generateId';
import { roundCents } from './money';
import { normalizeEmail } from './personEmail';
import { MAX_RECEIPT_PHOTOS } from './receiptImages';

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

const SPLIT_TYPES: readonly SplitType[] = ['equal', 'manual', 'percentage', 'itemized'];

function invalidFile(): never {
  throw new Error('Invalid file format');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() !== '' ? value : fallback;
}

function parseParticipant(raw: unknown): User {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '' || typeof raw.name !== 'string') {
    return invalidFile();
  }
  const email = normalizeEmail(raw.email);
  return { id: raw.id, name: raw.name, ...(email ? { email } : {}) };
}

function parseShares(raw: unknown): { userId: string; amount: number }[] {
  if (!Array.isArray(raw)) return invalidFile();
  return raw.map(entry => {
    if (!isRecord(entry) || typeof entry.userId !== 'string' || !isFiniteNumber(entry.amount)) {
      return invalidFile();
    }
    return { userId: entry.userId, amount: entry.amount };
  });
}

function parseExpense(raw: unknown): Expense {
  if (!isRecord(raw) || !isFiniteNumber(raw.amount)) return invalidFile();

  // Legacy single-payer exports stored `paidBy` as a bare user id.
  const paidBy =
    typeof raw.paidBy === 'string'
      ? [{ userId: raw.paidBy, amount: raw.amount }]
      : parseShares(raw.paidBy);
  const splitType = SPLIT_TYPES.includes(raw.splitType as SplitType)
    ? (raw.splitType as SplitType)
    : 'manual';
  const currency = normalizeCurrency(raw.currency);
  const receiptBreakdown = sanitizeReceiptBreakdown(raw.receiptBreakdown);
  const splitPercentages =
    isRecord(raw.splitPercentages) && Object.values(raw.splitPercentages).every(isFiniteNumber)
      ? (raw.splitPercentages as Record<string, number>)
      : undefined;
  // Only embedded images are accepted so an imported file cannot make the app
  // fetch a remote URL.
  const receiptImage =
    typeof raw.receiptImage === 'string' && raw.receiptImage.startsWith('data:image/')
      ? raw.receiptImage
      : undefined;
  const moreReceiptImages =
    receiptImage && Array.isArray(raw.moreReceiptImages)
      ? raw.moreReceiptImages
          .filter((img): img is string => typeof img === 'string' && img.startsWith('data:image/'))
          .slice(0, MAX_RECEIPT_PHOTOS - 1)
      : [];

  return {
    id: stringOr(raw.id, generateId()),
    description: typeof raw.description === 'string' ? raw.description : '',
    amount: raw.amount,
    ...(currency ? { currency } : {}),
    paidBy,
    splitType,
    splits: parseShares(raw.splits),
    ...(receiptImage ? { receiptImage } : {}),
    ...(moreReceiptImages.length > 0 ? { moreReceiptImages } : {}),
    ...(receiptBreakdown ? { receiptBreakdown } : {}),
    ...(splitPercentages ? { splitPercentages } : {}),
    createdAt: isFiniteNumber(raw.createdAt) ? raw.createdAt : Date.now(),
  };
}

function parsePayment(raw: unknown): Payment {
  if (
    !isRecord(raw) ||
    typeof raw.from !== 'string' ||
    typeof raw.to !== 'string' ||
    !isFiniteNumber(raw.amount)
  ) {
    return invalidFile();
  }
  const currency = normalizeCurrency(raw.currency);
  return {
    id: stringOr(raw.id, generateId()),
    from: raw.from,
    to: raw.to,
    amount: raw.amount,
    ...(currency ? { currency } : {}),
    ...(typeof raw.note === 'string' && raw.note !== '' ? { note: raw.note } : {}),
    createdAt: isFiniteNumber(raw.createdAt) ? raw.createdAt : Date.now(),
  };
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
    const data: unknown = JSON.parse(text);
    const raw = isRecord(data) ? data.event : undefined;
    if (
      !isRecord(raw) ||
      typeof raw.name !== 'string' ||
      raw.name.trim() === '' ||
      !Array.isArray(raw.participants) ||
      !Array.isArray(raw.expenses)
    ) {
      return invalidFile();
    }
    const defaultCurrency = normalizeCurrency(raw.defaultCurrency);
    const imported: Event = {
      id: generateId(),
      name: raw.name.trim(),
      ...(defaultCurrency ? { defaultCurrency } : {}),
      createdAt: isFiniteNumber(raw.createdAt) ? raw.createdAt : Date.now(),
      participants: raw.participants.map(parseParticipant),
      expenses: raw.expenses.map(parseExpense),
      payments: Array.isArray(raw.payments) ? raw.payments.map(parsePayment) : [],
    };
    return imported;
  }
}
