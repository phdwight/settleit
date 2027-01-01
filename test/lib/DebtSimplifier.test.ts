import { DebtSimplifier } from '@/lib/DebtSimplifier';
import type { Expense, User, Payment } from '@/lib/types';

describe('DebtSimplifier', () => {
  const simplifier = new DebtSimplifier();

  const users: User[] = [
    { id: 'alice', name: 'Alice' },
    { id: 'bob', name: 'Bob' },
    { id: 'charlie', name: 'Charlie' },
  ];

  it('returns empty array with no expenses', () => {
    expect(simplifier.simplify([], users)).toEqual([]);
  });

  it('returns empty array with no participants', () => {
    const expense: Expense = {
      id: '1',
      description: 'Dinner',
      amount: 100,
      paidBy: [{ userId: 'alice', amount: 100 }],
      splitType: 'equal',
      splits: [{ userId: 'alice', amount: 50 }, { userId: 'bob', amount: 50 }],
      createdAt: 1,
    };
    expect(simplifier.simplify([expense], [])).toEqual([]);
  });

  it('treats a payment left behind after its expense was deleted as owed back', () => {
    const payments: Payment[] = [{ id: 'p1', from: 'bob', to: 'alice', amount: 50, createdAt: 2 }];
    expect(simplifier.simplify([], users.slice(0, 2), payments)).toEqual([
      { from: 'alice', to: 'bob', amount: 50 },
    ]);
  });

  it('computes simple two-person debt', () => {
    const expenses: Expense[] = [{
      id: '1',
      description: 'Dinner',
      amount: 100,
      paidBy: [{ userId: 'alice', amount: 100 }],
      splitType: 'equal',
      splits: [
        { userId: 'alice', amount: 50 },
        { userId: 'bob', amount: 50 },
      ],
      createdAt: 1,
    }];

    const debts = simplifier.simplify(expenses, users.slice(0, 2));
    expect(debts).toEqual([
      { from: 'bob', to: 'alice', amount: 50 },
    ]);
  });

  it('supports the legacy single-payer format (paidBy as a string)', () => {
    const expenses = [{
      id: '1',
      description: 'Dinner',
      amount: 100,
      // Legacy shape: paidBy is a plain user id string, not an array.
      paidBy: 'alice',
      splitType: 'equal',
      splits: [
        { userId: 'alice', amount: 50 },
        { userId: 'bob', amount: 50 },
      ],
      createdAt: 1,
    }] as unknown as Expense[];

    const debts = simplifier.simplify(expenses, users.slice(0, 2));
    expect(debts).toEqual([
      { from: 'bob', to: 'alice', amount: 50 },
    ]);
  });

  it('simplifies three-person debts', () => {
    const expenses: Expense[] = [{
      id: '1',
      description: 'Dinner',
      amount: 90,
      paidBy: [{ userId: 'alice', amount: 90 }],
      splitType: 'equal',
      splits: [
        { userId: 'alice', amount: 30 },
        { userId: 'bob', amount: 30 },
        { userId: 'charlie', amount: 30 },
      ],
      createdAt: 1,
    }];

    const debts = simplifier.simplify(expenses, users);
    const totalOwed = debts.reduce((sum, d) => sum + d.amount, 0);
    expect(totalOwed).toBe(60); // bob(30) + charlie(30) owe alice
    expect(debts).toHaveLength(2);
    debts.forEach(d => expect(d.to).toBe('alice'));
  });

  it('nets out opposing debts', () => {
    const expenses: Expense[] = [
      {
        id: '1',
        description: 'Dinner',
        amount: 100,
        paidBy: [{ userId: 'alice', amount: 100 }],
        splitType: 'equal',
        splits: [
          { userId: 'alice', amount: 50 },
          { userId: 'bob', amount: 50 },
        ],
        createdAt: 1,
      },
      {
        id: '2',
        description: 'Taxi',
        amount: 100,
        paidBy: [{ userId: 'bob', amount: 100 }],
        splitType: 'equal',
        splits: [
          { userId: 'alice', amount: 50 },
          { userId: 'bob', amount: 50 },
        ],
        createdAt: 2,
      },
    ];

    const debts = simplifier.simplify(expenses, users.slice(0, 2));
    // They cancel out — no debts
    expect(debts).toEqual([]);
  });

  it('handles multi-payer expenses', () => {
    const expenses: Expense[] = [{
      id: '1',
      description: 'Dinner',
      amount: 90,
      paidBy: [
        { userId: 'alice', amount: 60 },
        { userId: 'bob', amount: 30 },
      ],
      splitType: 'equal',
      splits: [
        { userId: 'alice', amount: 30 },
        { userId: 'bob', amount: 30 },
        { userId: 'charlie', amount: 30 },
      ],
      createdAt: 1,
    }];

    const debts = simplifier.simplify(expenses, users);
    // alice net: +60-30=+30, bob net: +30-30=0, charlie net: -30
    expect(debts).toEqual([
      { from: 'charlie', to: 'alice', amount: 30 },
    ]);
  });

  it('a full settlement payment clears the debt', () => {
    const expenses: Expense[] = [{
      id: '1', description: 'Dinner', amount: 100,
      paidBy: [{ userId: 'alice', amount: 100 }],
      splitType: 'equal',
      splits: [{ userId: 'alice', amount: 50 }, { userId: 'bob', amount: 50 }],
      createdAt: 1,
    }];
    const payments: Payment[] = [{ id: 'p1', from: 'bob', to: 'alice', amount: 50, createdAt: 2 }];
    expect(simplifier.simplify(expenses, users.slice(0, 2), payments)).toEqual([]);
  });

  it('a partial settlement payment reduces the remaining debt', () => {
    const expenses: Expense[] = [{
      id: '1', description: 'Dinner', amount: 100,
      paidBy: [{ userId: 'alice', amount: 100 }],
      splitType: 'equal',
      splits: [{ userId: 'alice', amount: 50 }, { userId: 'bob', amount: 50 }],
      createdAt: 1,
    }];
    const payments: Payment[] = [{ id: 'p1', from: 'bob', to: 'alice', amount: 20, createdAt: 2 }];
    expect(simplifier.simplify(expenses, users.slice(0, 2), payments)).toEqual([
      { from: 'bob', to: 'alice', amount: 30 },
    ]);
  });

  it('never nets debts or payments across different currencies in simplifyByCurrency and simplify', () => {
    const expenses: Expense[] = [
      {
        id: 'e-php',
        description: 'Manila Dinner',
        amount: 1000,
        currency: 'PHP',
        paidBy: [{ userId: 'alice', amount: 1000 }],
        splitType: 'equal',
        splits: [
          { userId: 'alice', amount: 500 },
          { userId: 'bob', amount: 500 },
        ],
        createdAt: 1,
      },
      {
        id: 'e-usd',
        description: 'Hotel',
        amount: 100,
        currency: 'USD',
        paidBy: [{ userId: 'bob', amount: 100 }],
        splitType: 'equal',
        splits: [
          { userId: 'alice', amount: 50 },
          { userId: 'bob', amount: 50 },
        ],
        createdAt: 2,
      },
    ];
    const payments: Payment[] = [
      { id: 'p-php', from: 'bob', to: 'alice', amount: 200, currency: 'PHP', createdAt: 3 },
      { id: 'p-jpy', from: 'bob', to: 'alice', amount: 500, currency: 'JPY', createdAt: 4 },
    ];

    const groups = simplifier.simplifyByCurrency(expenses, users.slice(0, 2), payments, 'PHP');
    expect(groups.map(g => g.currencyKey)).toEqual(['PHP', 'USD', 'JPY']);
    expect(groups[0]).toMatchObject({
      currency: 'PHP',
      totalSpent: 1000,
      debts: [{ from: 'bob', to: 'alice', amount: 300, currency: 'PHP' }],
    });
    expect(groups[1]).toMatchObject({
      currency: 'USD',
      totalSpent: 100,
      debts: [{ from: 'alice', to: 'bob', amount: 50, currency: 'USD' }],
    });
    expect(groups[2]).toMatchObject({
      currency: 'JPY',
      totalSpent: 0,
      expenses: [],
      payments: [payments[1]],
      // A payment with no expense behind it is owed back to the sender.
      debts: [{ from: 'alice', to: 'bob', amount: 500, currency: 'JPY' }],
    });

    expect(simplifier.simplify(expenses, users.slice(0, 2), payments, 'PHP')).toEqual([
      { from: 'bob', to: 'alice', amount: 300, currency: 'PHP' },
      { from: 'alice', to: 'bob', amount: 50, currency: 'USD' },
      { from: 'alice', to: 'bob', amount: 500, currency: 'JPY' },
    ]);
  });

  it('collapses untagged and invalid codes separately from mixed-case ISO codes', () => {
    const expenses: Expense[] = [
      {
        id: 'e1',
        description: 'Legacy',
        amount: 20,
        paidBy: [{ userId: 'alice', amount: 20 }],
        splitType: 'equal',
        splits: [
          { userId: 'alice', amount: 10 },
          { userId: 'bob', amount: 10 },
        ],
        createdAt: 1,
      },
      {
        id: 'e2',
        description: 'Corrupt currency',
        amount: 10,
        currency: '$$$',
        paidBy: [{ userId: 'bob', amount: 10 }],
        splitType: 'equal',
        splits: [
          { userId: 'alice', amount: 5 },
          { userId: 'bob', amount: 5 },
        ],
        createdAt: 2,
      },
      {
        id: 'e3',
        description: 'Lowercase PHP',
        amount: 100,
        currency: 'php',
        paidBy: [{ userId: 'alice', amount: 100 }],
        splitType: 'equal',
        splits: [
          { userId: 'alice', amount: 50 },
          { userId: 'bob', amount: 50 },
        ],
        createdAt: 3,
      },
      {
        id: 'e4',
        description: 'Uppercase PHP',
        amount: 40,
        currency: 'PHP',
        paidBy: [{ userId: 'bob', amount: 40 }],
        splitType: 'equal',
        splits: [
          { userId: 'alice', amount: 20 },
          { userId: 'bob', amount: 20 },
        ],
        createdAt: 4,
      },
    ];

    const groups = simplifier.simplifyByCurrency(expenses, users.slice(0, 2));
    expect(groups.map(g => g.currencyKey)).toEqual(['PHP', '']);
    expect(groups[0]).toMatchObject({
      totalSpent: 140,
      debts: [{ from: 'bob', to: 'alice', amount: 30, currency: 'PHP' }],
    });
    expect(groups[1]).toMatchObject({
      totalSpent: 30,
      debts: [{ from: 'bob', to: 'alice', amount: 5 }],
    });
    expect('currency' in groups[1].debts[0]).toBe(false);
  });
});
