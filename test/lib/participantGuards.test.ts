import {
  hasPaidAnyExpense,
  getParticipantBlockReason,
  isParticipantRemovalBlocked,
} from '@/lib/participantGuards';
import type { Expense } from '@/lib/types';

const make = (paidBy: Expense['paidBy']): Expense => ({
  id: 'exp-1',
  description: 'x',
  amount: 10,
  paidBy,
  splitType: 'equal',
  splits: [],
  createdAt: 1,
});

describe('hasPaidAnyExpense', () => {
  it('returns false when there are no expenses', () => {
    expect(hasPaidAnyExpense('u1', [])).toBe(false);
  });

  it('returns true when the user is listed as a payer in any expense', () => {
    const expenses = [make([{ userId: 'u2', amount: 10 }]), make([{ userId: 'u1', amount: 10 }])];
    expect(hasPaidAnyExpense('u1', expenses)).toBe(true);
  });

  it('returns false when the user is not a payer on any expense', () => {
    const expenses = [make([{ userId: 'u2', amount: 10 }])];
    expect(hasPaidAnyExpense('u1', expenses)).toBe(false);
  });

  it('supports legacy single-payer string form', () => {
    const legacy = { ...make([]), paidBy: 'u1' as unknown as Expense['paidBy'] };
    expect(hasPaidAnyExpense('u1', [legacy])).toBe(true);
    expect(hasPaidAnyExpense('u2', [legacy])).toBe(false);
  });
});

describe('getParticipantBlockReason', () => {
  it('returns payer when user paid any expense', () => {
    expect(getParticipantBlockReason('u1', [make([{ userId: 'u1', amount: 10 }])])).toBe('payer');
    expect(isParticipantRemovalBlocked('u1', [make([{ userId: 'u1', amount: 10 }])])).toBe(true);
  });

  it('blocks removing a participant who exclusively owns a non-zero itemized item', () => {
    const exp: Expense = {
      id: 'exp-item',
      description: 'Dinner',
      amount: 30,
      paidBy: [{ userId: 'u1', amount: 30 }],
      splitType: 'itemized',
      splits: [
        { userId: 'u1', amount: 20 },
        { userId: 'u2', amount: 10 },
      ],
      receiptBreakdown: {
        items: [
          { id: 'i1', name: 'Steak', amount: 20, assignedTo: ['u1'] },
          { id: 'i2', name: 'Cake', amount: 10, assignedTo: ['u2'] },
        ],
        tax: 0,
        taxSplitMode: 'proportional',
        receiptTotal: 30,
      },
      createdAt: 1,
    };
    expect(getParticipantBlockReason('u2', [exp])).toBe('exclusiveItem');
    expect(isParticipantRemovalBlocked('u2', [exp])).toBe(true);
  });

  it('allows removing a participant who only shares itemized items with others', () => {
    const exp: Expense = {
      id: 'exp-shared',
      description: 'Pizza',
      amount: 20,
      paidBy: [{ userId: 'u1', amount: 20 }],
      splitType: 'itemized',
      splits: [
        { userId: 'u1', amount: 10 },
        { userId: 'u2', amount: 10 },
      ],
      receiptBreakdown: {
        items: [{ id: 'i1', name: 'Pizza', amount: 20, assignedTo: ['u1', 'u2'] }],
        tax: 0,
        taxSplitMode: 'proportional',
        receiptTotal: 20,
      },
      createdAt: 1,
    };
    expect(getParticipantBlockReason('u2', [exp])).toBeNull();
    expect(isParticipantRemovalBlocked('u2', [exp])).toBe(false);
  });

  it('blocks removing the sole remaining positive percentage holder', () => {
    const exp: Expense = {
      id: 'exp-pct',
      description: 'Gift',
      amount: 50,
      paidBy: [{ userId: 'u1', amount: 50 }],
      splitType: 'percentage',
      splits: [
        { userId: 'u2', amount: 50 },
        { userId: 'u3', amount: 0 },
      ],
      splitPercentages: { u2: 100, u3: 0 },
      createdAt: 1,
    };
    expect(getParticipantBlockReason('u2', [exp])).toBe('solePercentage');
    expect(getParticipantBlockReason('u3', [exp])).toBeNull();
  });

  it('ignores dangling assignee IDs when activeParticipantIds is provided', () => {
    const exp: Expense = {
      id: 'exp-dangling',
      description: 'Brunch',
      amount: 20,
      paidBy: [{ userId: 'u1', amount: 20 }],
      splitType: 'itemized',
      splits: [{ userId: 'u2', amount: 20 }],
      receiptBreakdown: {
        items: [{ id: 'i1', name: 'Waffles', amount: 20, assignedTo: ['u2', 'ghost'] }],
        tax: 0,
        taxSplitMode: 'proportional',
        receiptTotal: 20,
      },
      createdAt: 1,
    };
    expect(getParticipantBlockReason('u2', [exp], ['u1', 'u2'])).toBe('exclusiveItem');
    expect(isParticipantRemovalBlocked('u2', [exp], ['u1', 'u2'])).toBe(true);
    expect(getParticipantBlockReason('u1', [exp], ['u1', 'u2'])).toBe('payer');
  });
});
