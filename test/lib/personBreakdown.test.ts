import { buildPersonBreakdowns } from '@/lib/personBreakdown';
import { ItemizedSplitStrategy } from '@/lib/strategies/ItemizedSplitStrategy';
import { EqualSplitStrategy } from '@/lib/strategies/EqualSplitStrategy';
import { PercentageSplitStrategy } from '@/lib/strategies/PercentageSplitStrategy';
import { DebtSimplifier } from '@/lib/DebtSimplifier';
import { roundCents } from '@/lib/money';
import type { Expense, Payment, ReceiptBreakdown, User } from '@/lib/types';

function sumLineAmounts(lines: { amount: number }[]): number {
  return roundCents(lines.reduce((sum, line) => sum + line.amount, 0));
}

describe('buildPersonBreakdowns', () => {
  const itemized = new ItemizedSplitStrategy();
  const equal = new EqualSplitStrategy();
  const percentage = new PercentageSplitStrategy();
  const simplifier = new DebtSimplifier();

  const alice: User = { id: 'a', name: 'Alice' };
  const bob: User = { id: 'b', name: 'Bob' };
  const carol: User = { id: 'c', name: 'Carol' };

  it('handles empty participants and empty expenses', () => {
    expect(buildPersonBreakdowns([], [])).toEqual([]);
    expect(buildPersonBreakdowns([alice, bob], [])).toEqual([
      {
        userId: 'a',
        name: 'Alice',
        expenses: [],
        itemCount: 0,
        totalShare: 0,
        totalPaid: 0,
        settlementsPaid: 0,
        settlementsReceived: 0,
        netBalance: 0,
      },
      {
        userId: 'b',
        name: 'Bob',
        expenses: [],
        itemCount: 0,
        totalShare: 0,
        totalPaid: 0,
        settlementsPaid: 0,
        settlementsReceived: 0,
        netBalance: 0,
      },
    ]);
  });

  it('breaks down itemized receipt with solo items, shared items, and proportional tax reconciled to exact cents', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: 'i1', name: 'Pasta', amount: 635, assignedTo: ['a', 'b'] },
        { id: 'i2', name: 'Mango Shake', amount: 265, assignedTo: ['b', 'c'] },
      ],
      tax: 80.36,
      taxSplitMode: 'proportional',
      receiptTotal: 980.36,
    };
    const splits = itemized.calculate(980.36, ['a', 'b', 'c'], undefined, {
      receiptBreakdown: breakdown,
    });
    const expense: Expense = {
      id: 'exp-1',
      description: 'Zucca',
      amount: 980.36,
      paidBy: [{ userId: 'c', amount: 980.36 }],
      splitType: 'itemized',
      splits,
      receiptBreakdown: breakdown,
      createdAt: 1,
    };

    const result = buildPersonBreakdowns([alice, bob, carol], [expense]);

    for (const person of result) {
      const split = splits.find(s => s.userId === person.userId)!;
      expect(person.expenses).toHaveLength(1);
      expect(person.totalShare).toBe(split.amount);
      expect(person.expenses[0].totalShare).toBe(split.amount);
      expect(sumLineAmounts(person.expenses[0].lines)).toBe(split.amount);
      expect(person.expenses[0].lines.some(l => l.kind === 'adjustment')).toBe(false);
    }

    const aliceGroup = result[0].expenses[0];
    expect(aliceGroup.lines).toHaveLength(2);
    expect(aliceGroup.lines[0]).toMatchObject({
      kind: 'item',
      label: 'Pasta',
      fullAmount: 635,
      sharedCount: 2,
      amount: 317.5,
    });
    expect(aliceGroup.lines[1]).toMatchObject({
      kind: 'tax',
      taxSplitMode: 'proportional',
    });
    expect(result[0].itemCount).toBe(1);
    expect(result[1].itemCount).toBe(2);
    expect(result[2].itemCount).toBe(1);
    expect(result[2].totalPaid).toBe(980.36);
    expect(result[2].netBalance).toBe(roundCents(980.36 - result[2].totalShare));
  });

  it('splits tax equally among included participants and excludes unassigned participants with zero split', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: 'i1', name: 'Steak', amount: 30, assignedTo: ['a'] },
        { id: 'i2', name: 'Salad', amount: 10, assignedTo: ['b'] },
      ],
      tax: 4,
      taxSplitMode: 'equal',
      receiptTotal: 44,
    };
    const splits = itemized.calculate(44, ['a', 'b', 'c'], undefined, {
      receiptBreakdown: breakdown,
    });
    const expense: Expense = {
      id: 'exp-1',
      description: 'Steakhouse',
      amount: 44,
      paidBy: [{ userId: 'a', amount: 44 }],
      splitType: 'itemized',
      splits,
      receiptBreakdown: breakdown,
      createdAt: 1,
    };

    const result = buildPersonBreakdowns([alice, bob, carol], [expense]);

    expect(result[0].expenses[0].lines).toEqual([
      { id: 'item-i1-0', kind: 'item', label: 'Steak', amount: 30, fullAmount: 30, sharedCount: 1 },
      { id: 'tax', kind: 'tax', label: '', amount: 2, taxSplitMode: 'equal' },
    ]);
    expect(result[1].expenses[0].lines).toEqual([
      { id: 'item-i2-1', kind: 'item', label: 'Salad', amount: 10, fullAmount: 10, sharedCount: 1 },
      { id: 'tax', kind: 'tax', label: '', amount: 2, taxSplitMode: 'equal' },
    ]);
    expect(result[2].expenses).toEqual([]);
    expect(result[2].itemCount).toBe(0);
    expect(result[2].totalShare).toBe(0);
  });

  it.each([
    {
      name: 'single $10 3-way split',
      total: 10,
      breakdown: {
        items: [{ id: 'i1', name: 'Platter', amount: 10, assignedTo: ['a', 'b', 'c'] }],
        tax: 0,
        taxSplitMode: 'proportional' as const,
        receiptTotal: 10,
      },
    },
    {
      name: 'two $10 3-way splits',
      total: 20,
      breakdown: {
        items: [
          { id: 'i1', name: 'Dish 1', amount: 10, assignedTo: ['a', 'b', 'c'] },
          { id: 'i2', name: 'Dish 2', amount: 10, assignedTo: ['a', 'b', 'c'] },
        ],
        tax: 0,
        taxSplitMode: 'proportional' as const,
        receiptTotal: 20,
      },
    },
    {
      name: '$10 + $0.99 tax 3-way split',
      total: 10.99,
      breakdown: {
        items: [{ id: 'i1', name: 'Platter', amount: 10, assignedTo: ['a', 'b', 'c'] }],
        tax: 0.99,
        taxSplitMode: 'proportional' as const,
        receiptTotal: 10.99,
      },
    },
    {
      name: '$0.01 2-way split',
      total: 0.01,
      breakdown: {
        items: [{ id: 'i1', name: 'Penny Candy', amount: 0.01, assignedTo: ['a', 'b'] }],
        tax: 0,
        taxSplitMode: 'proportional' as const,
        receiptTotal: 0.01,
      },
    },
    {
      name: 'solo $30 + shared $10 3-way split (preserves exact solo item)',
      total: 40,
      breakdown: {
        items: [
          { id: 'i1', name: 'Solo Steak', amount: 30, assignedTo: ['a'] },
          { id: 'i2', name: 'Shared Sides', amount: 10, assignedTo: ['a', 'b', 'c'] },
        ],
        tax: 0,
        taxSplitMode: 'proportional' as const,
        receiptTotal: 40,
      },
    },
  ])('reconciles odd-cent case cleanly: $name', ({ name, total, breakdown }) => {
    const splits = itemized.calculate(total, ['a', 'b', 'c'], undefined, {
      receiptBreakdown: breakdown,
    });
    const expense: Expense = {
      id: 'exp-odd',
      description: name,
      amount: total,
      paidBy: [{ userId: 'a', amount: total }],
      splitType: 'itemized',
      splits,
      receiptBreakdown: breakdown,
      createdAt: 1,
    };

    const result = buildPersonBreakdowns([alice, bob, carol], [expense]);

    for (const person of result) {
      const split = splits.find(s => s.userId === person.userId)!;
      if (person.expenses.length === 0) {
        expect(split.amount).toBe(0);
        continue;
      }
      const lines = person.expenses[0].lines;
      expect(sumLineAmounts(lines)).toBe(split.amount);
      expect(lines.some(l => l.kind === 'adjustment')).toBe(false);
    }

    if (name.includes('preserves exact solo item')) {
      const soloLine = result[0].expenses[0].lines.find(l => l.label === 'Solo Steak');
      expect(soloLine?.amount).toBe(30);
    }
  });

  it('handles negative discount items accurately', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: 'i1', name: 'Entree A', amount: 30, assignedTo: ['a'] },
        { id: 'i2', name: 'Entree B', amount: 20, assignedTo: ['b'] },
        { id: 'i3', name: 'Coupon', amount: -10, assignedTo: ['a', 'b'] },
      ],
      tax: 4,
      taxSplitMode: 'proportional',
      receiptTotal: 44,
    };
    const splits = itemized.calculate(44, ['a', 'b'], undefined, {
      receiptBreakdown: breakdown,
    });
    const expense: Expense = {
      id: 'exp-disc',
      description: 'Bistro',
      amount: 44,
      paidBy: [{ userId: 'a', amount: 44 }],
      splitType: 'itemized',
      splits,
      receiptBreakdown: breakdown,
      createdAt: 1,
    };

    const result = buildPersonBreakdowns([alice, bob], [expense]);
    expect(result[0].expenses[0].lines).toEqual([
      { id: 'item-i1-0', kind: 'item', label: 'Entree A', amount: 30, fullAmount: 30, sharedCount: 1 },
      { id: 'item-i3-2', kind: 'item', label: 'Coupon', amount: -5, fullAmount: -10, sharedCount: 2 },
      { id: 'tax', kind: 'tax', label: '', amount: 2.5, taxSplitMode: 'proportional' },
    ]);
    expect(sumLineAmounts(result[0].expenses[0].lines)).toBe(27.5);
    expect(sumLineAmounts(result[1].expenses[0].lines)).toBe(16.5);
  });

  it('handles free $0.00 items with non-zero tax (equal fallback) and with zero tax', () => {
    const taxedFreeBreakdown: ReceiptBreakdown = {
      items: [{ id: 'i1', name: 'Free sample', amount: 0, assignedTo: ['a', 'b'] }],
      tax: 5,
      taxSplitMode: 'proportional',
      receiptTotal: 5,
    };
    const taxedFreeSplits = itemized.calculate(5, ['a', 'b', 'c'], undefined, {
      receiptBreakdown: taxedFreeBreakdown,
    });
    const zeroTaxFreeBreakdown: ReceiptBreakdown = {
      items: [{ id: 'i2', name: 'Tap water', amount: 0, assignedTo: ['c'] }],
      tax: 0,
      taxSplitMode: 'proportional',
      receiptTotal: 0,
    };
    const zeroTaxFreeSplits = itemized.calculate(0, ['c'], undefined, {
      receiptBreakdown: zeroTaxFreeBreakdown,
    });

    const result = buildPersonBreakdowns(
      [alice, bob, carol],
      [
        {
          id: 'exp-1',
          description: 'Samples',
          amount: 5,
          paidBy: [{ userId: 'a', amount: 5 }],
          splitType: 'itemized',
          splits: taxedFreeSplits,
          receiptBreakdown: taxedFreeBreakdown,
          createdAt: 1,
        },
        {
          id: 'exp-2',
          description: 'Water',
          amount: 0,
          paidBy: [{ userId: 'c', amount: 0 }],
          splitType: 'itemized',
          splits: zeroTaxFreeSplits,
          receiptBreakdown: zeroTaxFreeBreakdown,
          createdAt: 2,
        },
      ]
    );

    expect(result[0].expenses[0].lines).toEqual([
      { id: 'item-i1-0', kind: 'item', label: 'Free sample', amount: 0, fullAmount: 0, sharedCount: 2 },
      { id: 'tax', kind: 'tax', label: '', amount: 2.5, taxSplitMode: 'proportional' },
    ]);
    expect(result[1].totalShare).toBe(2.5);
    expect(result[2].expenses[0].lines).toEqual([
      { id: 'item-i2-0', kind: 'item', label: 'Tap water', amount: 0, fullAmount: 0, sharedCount: 1 },
    ]);
    expect(result[2].totalShare).toBe(0);
  });

  it('handles equal, manual, and percentage expenses and omits zero shares', () => {
    const equalSplits = equal.calculate(30, ['a', 'b', 'c']);
    const pctSplits = percentage.calculate(100, ['a', 'b'], undefined, {
      percentages: { a: 25, b: 75 },
    });

    const expenses: Expense[] = [
      {
        id: 'e-eq',
        description: 'Cab',
        amount: 30,
        paidBy: [{ userId: 'a', amount: 30 }],
        splitType: 'equal',
        splits: equalSplits,
        createdAt: 1,
      },
      {
        id: 'e-man',
        description: 'Snacks',
        amount: 20,
        paidBy: [{ userId: 'b', amount: 20 }],
        splitType: 'manual',
        splits: [
          { userId: 'a', amount: 20 },
          { userId: 'b', amount: 0 },
        ],
        createdAt: 2,
      },
      {
        id: 'e-pct',
        description: 'Hotel',
        amount: 100,
        paidBy: [{ userId: 'c', amount: 100 }],
        splitType: 'percentage',
        splits: pctSplits,
        splitPercentages: { a: 25, b: 75 },
        createdAt: 3,
      },
    ];

    const result = buildPersonBreakdowns([alice, bob, carol], expenses);

    // Alice: Cab (equal 3 ways), Snacks (manual 20), Hotel (25%)
    expect(result[0].expenses.map(e => e.lines[0])).toEqual([
      {
        id: 'expense-e-eq',
        kind: 'expense',
        label: 'Cab',
        amount: 10,
        fullAmount: 30,
        splitType: 'equal',
        sharedCount: 3,
      },
      {
        id: 'expense-e-man',
        kind: 'expense',
        label: 'Snacks',
        amount: 20,
        fullAmount: 20,
        splitType: 'manual',
      },
      {
        id: 'expense-e-pct',
        kind: 'expense',
        label: 'Hotel',
        amount: 25,
        fullAmount: 100,
        splitType: 'percentage',
        percentage: 25,
      },
    ]);
    expect(result[0].totalShare).toBe(55);

    // Bob: zero manual share omitted
    expect(result[1].expenses.map(e => e.expenseId)).toEqual(['e-eq', 'e-pct']);
    expect(result[1].totalShare).toBe(85);
    expect(result[2].totalShare).toBe(10);
  });

  it('matches DebtSimplifier net balances with multi-payer, legacy string paidBy, and payments', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        description: 'Dinner',
        amount: 90,
        paidBy: [
          { userId: 'a', amount: 60 },
          { userId: 'b', amount: 30 },
        ],
        splitType: 'equal',
        splits: equal.calculate(90, ['a', 'b', 'c']),
        createdAt: 1,
      },
      {
        id: 'e2',
        description: 'Legacy Taxi',
        amount: 30,
        paidBy: 'b' as unknown as Expense['paidBy'],
        splitType: 'equal',
        splits: equal.calculate(30, ['a', 'b', 'c']),
        createdAt: 2,
      },
    ];
    const payments: Payment[] = [
      { id: 'p1', from: 'c', to: 'a', amount: 15, createdAt: 3 },
    ];

    const result = buildPersonBreakdowns([alice, bob, carol], expenses, payments);
    const debts = simplifier.simplify(expenses, [alice, bob, carol], payments);

    const positiveNetSum = roundCents(
      result.filter(p => p.netBalance > 0).reduce((s, p) => s + p.netBalance, 0)
    );
    const debtSum = roundCents(debts.reduce((s, d) => s + d.amount, 0));
    expect(positiveNetSum).toBe(debtSum);

    expect(result[0]).toMatchObject({
      totalPaid: 60,
      totalShare: 40,
      settlementsPaid: 0,
      settlementsReceived: 15,
      netBalance: 5,
    });
    expect(result[1]).toMatchObject({
      totalPaid: 60,
      totalShare: 40,
      settlementsPaid: 0,
      settlementsReceived: 0,
      netBalance: 20,
    });
    expect(result[2]).toMatchObject({
      totalPaid: 0,
      totalShare: 40,
      settlementsPaid: 15,
      settlementsReceived: 0,
      netBalance: -25,
    });
  });

  it('defensively handles missing/empty breakdowns, malformed assignedTo, duplicate/ghost IDs, non-finite numbers, adjustment lines, and orphan users', () => {
    const expenses = [
      {
        id: 'e-missing-bd',
        description: 'Missing breakdown',
        amount: 15,
        paidBy: [{ userId: 'a', amount: 15 }],
        splitType: 'itemized' as const,
        splits: [{ userId: 'a', amount: 15 }],
        createdAt: 1,
      },
      {
        id: 'e-empty-bd',
        description: 'Empty breakdown',
        amount: 10,
        paidBy: [{ userId: 'a', amount: 10 }],
        splitType: 'itemized' as const,
        splits: [{ userId: 'b', amount: 10 }],
        receiptBreakdown: {
          items: [],
          tax: 0,
          taxSplitMode: 'proportional' as const,
          receiptTotal: 10,
        },
        createdAt: 2,
      },
      {
        id: 'e-bad',
        description: 'Malformed receipt',
        amount: 20,
        paidBy: [{ userId: 'ghost-payer', amount: 20 }],
        splitType: 'itemized' as const,
        splits: [
          { userId: 'a', amount: 12 }, // out-of-sync with item amount 10 -> +2.00 adjustment
          { userId: 'ghost-split', amount: 8 },
          { userId: 'a', amount: Number.NaN },
        ],
        receiptBreakdown: {
          items: [
            { id: '', name: '   ', amount: 10, assignedTo: ['a', 'a', 'non-split-id'] },
            { id: 'bad1', name: 'BadAmt', amount: Number.POSITIVE_INFINITY, assignedTo: ['a'] },
            { id: 'bad2', name: 'BadAssign', amount: 5, assignedTo: 'a' },
            { id: 'ghost', name: 'GhostItem', amount: 8, assignedTo: ['ghost-split'] },
          ],
          tax: Number.NaN,
          taxSplitMode: 'proportional' as const,
          receiptTotal: 20,
        },
        createdAt: 3,
      },
    ] as unknown as Expense[];

    const result = buildPersonBreakdowns([alice, alice, bob], expenses);
    expect(result.map(p => p.userId)).toEqual(['a', 'b', 'ghost-payer', 'ghost-split']);

    const aliceMalformed = result[0].expenses.find(e => e.expenseId === 'e-bad')!;
    expect(aliceMalformed.lines).toEqual([
      { id: 'item-0-0', kind: 'item', label: '', amount: 10, fullAmount: 10, sharedCount: 1 },
      { id: 'item-bad1-1', kind: 'item', label: 'BadAmt', amount: 0, fullAmount: 0, sharedCount: 1 },
      { id: 'adjustment', kind: 'adjustment', label: '', amount: 2 },
    ]);
    expect(sumLineAmounts(aliceMalformed.lines)).toBe(12);

    const ghostPayer = result.find(p => p.userId === 'ghost-payer')!;
    expect(ghostPayer.name).toBeNull();
    expect(ghostPayer.totalPaid).toBe(20);

    const ghostSplit = result.find(p => p.userId === 'ghost-split')!;
    expect(ghostSplit.name).toBeNull();
    expect(ghostSplit.totalShare).toBe(8);
    expect(Object.is(ghostSplit.totalPaid, -0)).toBe(false);
  });

  it('handles proportional tax when a participant nets to 0 via discount and omits tax lines that round to 0.00', () => {
    const netZeroBreakdown: ReceiptBreakdown = {
      items: [
        { id: 'i1', name: 'Drink', amount: 10, assignedTo: ['a'] },
        { id: 'i2', name: 'Voucher', amount: -10, assignedTo: ['a'] },
        { id: 'i3', name: 'Entree', amount: 20, assignedTo: ['b'] },
      ],
      tax: 2,
      taxSplitMode: 'proportional',
      receiptTotal: 22,
    };
    const netZeroSplits = itemized.calculate(22, ['a', 'b'], undefined, {
      receiptBreakdown: netZeroBreakdown,
    });
    const tinyTaxBreakdown: ReceiptBreakdown = {
      items: [
        { id: 'i1', name: 'Gum', amount: 0.1, assignedTo: ['a'] },
        { id: 'i2', name: 'Feast', amount: 100, assignedTo: ['b'] },
      ],
      tax: 0.01,
      taxSplitMode: 'proportional',
      receiptTotal: 100.11,
    };
    const tinyTaxSplits = itemized.calculate(100.11, ['a', 'b'], undefined, {
      receiptBreakdown: tinyTaxBreakdown,
    });

    const netZeroResult = buildPersonBreakdowns(
      [alice, bob],
      [
        {
          id: 'e-net-zero',
          description: 'Net Zero',
          amount: 22,
          paidBy: [{ userId: 'b', amount: 22 }],
          splitType: 'itemized',
          splits: netZeroSplits,
          receiptBreakdown: netZeroBreakdown,
          createdAt: 1,
        },
      ]
    );
    expect(netZeroResult[0].expenses[0].lines.some(l => l.kind === 'tax')).toBe(false);
    expect(sumLineAmounts(netZeroResult[0].expenses[0].lines)).toBe(0);
    expect(netZeroResult[1].expenses[0].lines.find(l => l.kind === 'tax')?.amount).toBe(2);

    const tinyTaxResult = buildPersonBreakdowns(
      [alice, bob],
      [
        {
          id: 'e-tiny-tax',
          description: 'Tiny Tax',
          amount: 100.11,
          paidBy: [{ userId: 'b', amount: 100.11 }],
          splitType: 'itemized',
          splits: tinyTaxSplits,
          receiptBreakdown: tinyTaxBreakdown,
          createdAt: 2,
        },
      ]
    );
    expect(tinyTaxResult[0].expenses[0].lines.some(l => l.kind === 'tax')).toBe(false);
    expect(sumLineAmounts(tinyTaxResult[0].expenses[0].lines)).toBe(
      tinyTaxSplits.find(s => s.userId === 'a')!.amount
    );
    expect(tinyTaxResult[1].expenses[0].lines.find(l => l.kind === 'tax')?.amount).toBe(0.01);
  });

  it('absorbs negative rounding deltas across multiple fractional lines without an adjustment line', () => {
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: 'i1', name: 'Dish 1', amount: 20, assignedTo: ['a', 'b', 'c'] },
        { id: 'i2', name: 'Dish 2', amount: 20, assignedTo: ['a', 'b', 'c'] },
      ],
      tax: 0,
      taxSplitMode: 'proportional',
      receiptTotal: 40,
    };
    // Each dish is 6.6666... -> Math.round = 6.67 each (sum 13.34), so target 13.33 forces delta = -1.
    const expense: Expense = {
      id: 'e-neg-delta',
      description: 'Shared Feast',
      amount: 40,
      paidBy: [{ userId: 'a', amount: 40 }],
      splitType: 'itemized',
      splits: [
        { userId: 'a', amount: 13.34 },
        { userId: 'b', amount: 13.33 },
        { userId: 'c', amount: 13.33 },
      ],
      receiptBreakdown: breakdown,
      createdAt: 1,
    };

    const result = buildPersonBreakdowns([alice, bob, carol], [expense]);
    const bobLines = result[1].expenses[0].lines;
    expect(bobLines.map(l => l.amount)).toEqual([6.66, 6.67]);
    expect(bobLines.some(l => l.kind === 'adjustment')).toBe(false);
    expect(sumLineAmounts(bobLines)).toBe(13.33);
  });

  it('rounds aggregated sub-cent splits once at the end to match DebtSimplifier', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        description: 'Subcent 1',
        amount: 0.01,
        paidBy: [{ userId: 'a', amount: 0.01 }],
        splitType: 'manual',
        splits: [
          { userId: 'a', amount: 0.004 },
          { userId: 'b', amount: 0.006 },
        ],
        createdAt: 1,
      },
      {
        id: 'e2',
        description: 'Subcent 2',
        amount: 0.01,
        paidBy: [{ userId: 'a', amount: 0.01 }],
        splitType: 'manual',
        splits: [
          { userId: 'a', amount: 0.004 },
          { userId: 'b', amount: 0.006 },
        ],
        createdAt: 2,
      },
    ];

    const result = buildPersonBreakdowns([alice, bob], expenses);
    const debts = simplifier.simplify(expenses, [alice, bob]);

    expect(result[0].totalShare).toBe(0.01);
    expect(result[0].netBalance).toBe(0.01);
    expect(result[1].totalShare).toBe(0.01);
    expect(result[1].netBalance).toBe(-0.01);
    expect(debts).toEqual([{ from: 'b', to: 'a', amount: 0.01 }]);
  });
});
