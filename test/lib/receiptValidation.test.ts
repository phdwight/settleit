import { validateItemizedBreakdown, validatePercentages } from '@/lib/receiptValidation';
import type { ReceiptBreakdown } from '@/lib/types';

describe('receiptValidation', () => {
  describe('validateItemizedBreakdown', () => {
    it('passes when items + tax match total and all items are assigned', () => {
      const breakdown: ReceiptBreakdown = {
        items: [
          { id: '1', name: 'Burger', amount: 15, assignedTo: ['a'] },
          { id: '2', name: 'Fries', amount: 5, assignedTo: ['a', 'b'] },
        ],
        tax: 2,
        taxSplitMode: 'proportional',
        receiptTotal: 22,
      };
      const result = validateItemizedBreakdown(22, breakdown, ['a', 'b', 'c']);
      expect(result.isValid).toBe(true);
      expect(result.isBalanced).toBe(true);
      expect(result.difference).toBe(0);
      expect(result.unassignedItemIds).toEqual([]);
      expect(result.includedParticipantIds).toEqual(['a', 'b']);
      expect(result.hasNegativeShare).toBe(false);
    });

    it('detects unbalanced total difference', () => {
      const breakdown: ReceiptBreakdown = {
        items: [{ id: '1', name: 'Burger', amount: 15, assignedTo: ['a'] }],
        tax: 1,
        taxSplitMode: 'proportional',
        receiptTotal: 18,
      };
      const result = validateItemizedBreakdown(18, breakdown, ['a']);
      expect(result.isBalanced).toBe(false);
      expect(result.isValid).toBe(false);
      expect(result.difference).toBe(2);
    });

    it('flags non-zero unassigned items while allowing $0 unassigned items', () => {
      const breakdown: ReceiptBreakdown = {
        items: [
          { id: '1', name: 'Water', amount: 0, assignedTo: [] },
          { id: '2', name: 'Pasta', amount: 18, assignedTo: [] },
          { id: '3', name: 'Drink', amount: 4, assignedTo: ['removed-user'] },
        ],
        tax: 0,
        taxSplitMode: 'proportional',
        receiptTotal: 22,
      };
      const result = validateItemizedBreakdown(22, breakdown, ['a']);
      expect(result.unassignedItemIds).toEqual(['2', '3']);
      expect(result.isValid).toBe(false);
    });

    it('flags negative per-person share from discount exceeding items', () => {
      const breakdown: ReceiptBreakdown = {
        items: [
          { id: '1', name: 'Coffee', amount: 5, assignedTo: ['a'] },
          { id: '2', name: 'Meal', amount: 25, assignedTo: ['b'] },
          { id: '3', name: 'Voucher', amount: -10, assignedTo: ['a'] },
        ],
        tax: 0,
        taxSplitMode: 'proportional',
        receiptTotal: 20,
      };
      const result = validateItemizedBreakdown(20, breakdown, ['a', 'b']);
      expect(result.hasNegativeShare).toBe(true);
      expect(result.isValid).toBe(false);
    });

    it('rejects negative tax', () => {
      const breakdown: ReceiptBreakdown = {
        items: [
          { id: '1', name: 'Snack', amount: 2, assignedTo: ['a'] },
          { id: '2', name: 'Main', amount: 28, assignedTo: ['b'] },
        ],
        tax: -10,
        taxSplitMode: 'equal',
        receiptTotal: 20,
      };
      const result = validateItemizedBreakdown(20, breakdown, ['a', 'b']);
      expect(result.hasNegativeTax).toBe(true);
      expect(result.isValid).toBe(false);
    });

    it('rejects empty items or non-positive total', () => {
      const empty: ReceiptBreakdown = {
        items: [],
        tax: 0,
        taxSplitMode: 'proportional',
        receiptTotal: 0,
      };
      expect(validateItemizedBreakdown(10, empty, ['a']).isValid).toBe(false);
      expect(validateItemizedBreakdown(0, empty, ['a']).isValid).toBe(false);
    });
  });

  describe('validatePercentages', () => {
    it('passes when percentages sum to 100%', () => {
      expect(validatePercentages({ a: 33.33, b: 33.33, c: 33.34 }, ['a', 'b', 'c'])).toEqual({
        totalPercent: 100,
        remainingPercent: 0,
        hasNegative: false,
        isValid: true,
      });
    });

    it('allows tolerance up to 0.01%', () => {
      const result = validatePercentages({ a: 33.33, b: 33.33, c: 33.33 }, ['a', 'b', 'c']);
      expect(result.isValid).toBe(true);
      expect(result.remainingPercent).toBe(0.01);
    });

    it('rejects sums outside 100%', () => {
      const result = validatePercentages({ a: 60, b: 30 }, ['a', 'b']);
      expect(result.isValid).toBe(false);
      expect(result.remainingPercent).toBe(10);
    });

    it('rejects negative percentages or empty participants', () => {
      expect(validatePercentages({ a: 120, b: -20 }, ['a', 'b']).hasNegative).toBe(true);
      expect(validatePercentages({ a: 120, b: -20 }, ['a', 'b']).isValid).toBe(false);
      expect(validatePercentages({}, []).isValid).toBe(false);
    });
  });
});
