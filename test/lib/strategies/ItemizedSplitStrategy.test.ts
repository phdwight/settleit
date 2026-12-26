import { ItemizedSplitStrategy } from '@/lib/strategies/ItemizedSplitStrategy';
import { roundCents } from '@/lib/money';
import type { ReceiptBreakdown } from '@/lib/types';

describe('ItemizedSplitStrategy', () => {
  const strategy = new ItemizedSplitStrategy();

  it('has type "itemized"', () => {
    expect(strategy.type).toBe('itemized');
  });

  it('returns empty array for no participants or missing breakdown', () => {
    const breakdown: ReceiptBreakdown = {
      items: [{ id: '1', name: 'Burger', amount: 20, assignedTo: ['a'] }],
      tax: 0,
      taxSplitMode: 'proportional',
      receiptTotal: 20,
    };
    expect(strategy.calculate(20, [], undefined, { receiptBreakdown: breakdown })).toEqual([]);
    expect(strategy.calculate(20, ['a', 'b'])).toEqual([]);
  });

  it('splits items and proportional tax to exact cent total', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: '1', name: 'Steak', amount: 30, assignedTo: ['a'] },
        { id: '2', name: 'Salad', amount: 10, assignedTo: ['b'] },
      ],
      tax: 4,
      taxSplitMode: 'proportional',
      receiptTotal: 44,
    };
    const result = strategy.calculate(44, ['a', 'b'], undefined, {
      receiptBreakdown: breakdown,
    });
    expect(result).toEqual([
      { userId: 'a', amount: 33 },
      { userId: 'b', amount: 11 },
    ]);
  });

  it('splits tax equally among included participants when taxSplitMode is equal', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: '1', name: 'Steak', amount: 30, assignedTo: ['a'] },
        { id: '2', name: 'Salad', amount: 10, assignedTo: ['b'] },
      ],
      tax: 4,
      taxSplitMode: 'equal',
      receiptTotal: 44,
    };
    const result = strategy.calculate(44, ['a', 'b', 'c'], undefined, {
      receiptBreakdown: breakdown,
    });
    expect(result).toEqual([
      { userId: 'a', amount: 32 },
      { userId: 'b', amount: 12 },
      { userId: 'c', amount: 0 },
    ]);
  });

  it('handles shared items and deduplicates duplicate assignee IDs', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: '1', name: 'Pizza', amount: 20, assignedTo: ['a', 'a', 'b'] },
        { id: '2', name: 'Drink', amount: 5, assignedTo: ['b'] },
      ],
      tax: 2.5,
      taxSplitMode: 'proportional',
      receiptTotal: 27.5,
    };
    const result = strategy.calculate(27.5, ['a', 'b'], undefined, {
      receiptBreakdown: breakdown,
    });
    // Subtotals: a=10, b=15 (ratio 2:3), tax: a=1, b=1.5 => a=11, b=16.5
    expect(result).toEqual([
      { userId: 'a', amount: 11 },
      { userId: 'b', amount: 16.5 },
    ]);
  });

  it('ensures rounding remainders still sum exactly to totalAmount', () => {
    const breakdown: ReceiptBreakdown = {
      items: [{ id: '1', name: 'Platter', amount: 10, assignedTo: ['a', 'b', 'c'] }],
      tax: 0.99,
      taxSplitMode: 'proportional',
      receiptTotal: 10.99,
    };
    const result = strategy.calculate(10.99, ['a', 'b', 'c'], undefined, {
      receiptBreakdown: breakdown,
    });
    const sum = roundCents(result.reduce((s, r) => s + r.amount, 0));
    expect(sum).toBe(10.99);
    expect(result).toEqual([
      { userId: 'a', amount: 3.67 },
      { userId: 'b', amount: 3.66 },
      { userId: 'c', amount: 3.66 },
    ]);
  });

  it('handles negative discount items accurately', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: '1', name: 'Entree A', amount: 30, assignedTo: ['a'] },
        { id: '2', name: 'Entree B', amount: 20, assignedTo: ['b'] },
        { id: '3', name: 'Coupon', amount: -10, assignedTo: ['a', 'b'] },
      ],
      tax: 4,
      taxSplitMode: 'proportional',
      receiptTotal: 44,
    };
    const result = strategy.calculate(44, ['a', 'b'], undefined, {
      receiptBreakdown: breakdown,
    });
    // Subtotals: a=25, b=15 -> tax 4 proportional: a=2.5, b=1.5 -> a=27.5, b=16.5
    expect(result).toEqual([
      { userId: 'a', amount: 27.5 },
      { userId: 'b', amount: 16.5 },
    ]);
  });

  it('falls back to equal tax split when item subtotals are zero', () => {
    const breakdown: ReceiptBreakdown = {
      items: [{ id: '1', name: 'Free sample', amount: 0, assignedTo: ['a', 'b'] }],
      tax: 5,
      taxSplitMode: 'proportional',
      receiptTotal: 5,
    };
    const result = strategy.calculate(5, ['a', 'b', 'c'], undefined, {
      receiptBreakdown: breakdown,
    });
    expect(result).toEqual([
      { userId: 'a', amount: 2.5 },
      { userId: 'b', amount: 2.5 },
      { userId: 'c', amount: 0 },
    ]);
  });

  it('ignores assignees who are not in participantIds', () => {
    const breakdown: ReceiptBreakdown = {
      items: [{ id: '1', name: 'Dish', amount: 20, assignedTo: ['a', 'ghost'] }],
      tax: 0,
      taxSplitMode: 'proportional',
      receiptTotal: 20,
    };
    const result = strategy.calculate(20, ['a', 'b'], undefined, {
      receiptBreakdown: breakdown,
    });
    expect(result).toEqual([
      { userId: 'a', amount: 20 },
      { userId: 'b', amount: 0 },
    ]);
  });

  it('clamps negative tax defensively to 0 so shares remain proportional to items', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: '1', name: 'Snack', amount: 10, assignedTo: ['a'] },
        { id: '2', name: 'Main', amount: 30, assignedTo: ['b'] },
      ],
      tax: -10,
      taxSplitMode: 'equal',
      receiptTotal: 40,
    };
    const result = strategy.calculate(40, ['a', 'b'], undefined, {
      receiptBreakdown: breakdown,
    });
    expect(result).toEqual([
      { userId: 'a', amount: 10 },
      { userId: 'b', amount: 30 },
    ]);
  });
});
