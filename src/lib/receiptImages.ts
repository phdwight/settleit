import type { Expense } from './types';

/** Most photos one expense may carry (a long receipt taken in several shots). */
export const MAX_RECEIPT_PHOTOS = 5;

/** All receipt photos of an expense, in the order they were taken. */
export function getReceiptImages(
  expense: Pick<Expense, 'receiptImage' | 'moreReceiptImages'>
): string[] {
  if (!expense.receiptImage) return [];
  const more = Array.isArray(expense.moreReceiptImages) ? expense.moreReceiptImages : [];
  return [expense.receiptImage, ...more];
}
