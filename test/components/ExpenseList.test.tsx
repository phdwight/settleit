import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import { ExpenseList } from '@/components/ExpenseList';
import type { AppState, Expense } from '@/lib/types';

function renderWithExpenses(expenses: Expense[]) {
  const state: AppState = {
    events: [
      {
        id: 'evt-1',
        name: 'Dinner',
        createdAt: 1000,
        participants: [
          { id: 'u1', name: 'D' },
          { id: 'u2', name: 'A' },
          { id: 'u3', name: 'B' },
        ],
        expenses,
        payments: [],
      },
    ],
    activeEventId: 'evt-1',
  };
  localStorage.setItem('settleit_state', JSON.stringify(state));
  return render(
    <AppProvider>
      <ExpenseList />
    </AppProvider>
  );
}

describe('ExpenseList receipt breakdown dropdown', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('toggles open and renders itemized rows with deduplicated assignee tags, unassigned fallback, and tax footer', async () => {
    const user = userEvent.setup();
    const expense: Expense = {
      id: 'exp-1',
      description: 'ZUCCA INC.',
      amount: 980.36,
      paidBy: [{ userId: 'u3', amount: 980.36 }],
      splitType: 'itemized',
      splits: [
        { userId: 'u1', amount: 345.85 },
        { userId: 'u2', amount: 490.18 },
        { userId: 'u3', amount: 144.33 },
      ],
      receiptBreakdown: {
        items: [
          { id: 'i1', name: 'PA-ALLO SCOGLIO', amount: 635, assignedTo: ['u1', 'u2', 'u1'] },
          { id: 'i2', name: 'BV-MANGO', amount: 265, assignedTo: ['u2', 'u3'] },
          { id: 'i3', name: 'Water', amount: 0, assignedTo: [] },
        ],
        tax: 80.36,
        taxSplitMode: 'proportional',
        receiptTotal: 980.36,
      },
      createdAt: 2000,
    };

    renderWithExpenses([expense]);
    const summary = screen.getByText('3 items · Tax & fees: 80.36');
    const details = summary.closest('details');
    expect(details).not.toHaveAttribute('open');

    await user.click(summary);
    expect(details).toHaveAttribute('open');

    const lists = screen.getAllByRole('list');
    const breakdownList = lists[lists.length - 1];
    const rows = within(breakdownList).getAllByRole('listitem');
    expect(rows).toHaveLength(4);

    // Duplicate u1 should only appear once as a tag.
    expect(within(rows[0]).getByText('PA-ALLO SCOGLIO')).toBeInTheDocument();
    expect(within(rows[0]).getAllByText('D')).toHaveLength(1);
    expect(within(rows[0]).getByText('A')).toBeInTheDocument();
    expect(within(rows[0]).getByText('635.00')).toBeInTheDocument();

    expect(within(rows[1]).getByText('BV-MANGO')).toBeInTheDocument();
    expect(within(rows[1]).getByText('A')).toBeInTheDocument();
    expect(within(rows[1]).getByText('B')).toBeInTheDocument();
    expect(within(rows[1]).getByText('265.00')).toBeInTheDocument();

    expect(within(rows[2]).getByText('Water')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Unassigned')).toBeInTheDocument();
    expect(within(rows[2]).getByText('0.00')).toBeInTheDocument();

    expect(within(rows[3]).getByText('Tax & fees')).toBeInTheDocument();
    expect(within(rows[3]).getByText('80.36')).toBeInTheDocument();
  });

  it('omits the tax footer row when tax is zero', async () => {
    const user = userEvent.setup();
    const expense: Expense = {
      id: 'exp-2',
      description: 'Cafe',
      amount: 10,
      paidBy: [{ userId: 'u2', amount: 10 }],
      splitType: 'itemized',
      splits: [{ userId: 'u2', amount: 10 }],
      receiptBreakdown: {
        items: [{ id: 'i1', name: 'Latte', amount: 10, assignedTo: ['u2'] }],
        tax: 0,
        taxSplitMode: 'proportional',
        receiptTotal: 10,
      },
      createdAt: 2000,
    };

    renderWithExpenses([expense]);
    const summary = screen.getByText('1 item · Tax & fees: 0.00');
    await user.click(summary);

    const lists = screen.getAllByRole('list');
    const breakdownList = lists[lists.length - 1];
    const rows = within(breakdownList).getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(within(breakdownList).queryByText('Tax & fees')).not.toBeInTheDocument();
  });

  it('handles unknown participants, negative discounts, non-finite numbers, and malformed assignedTo', async () => {
    const user = userEvent.setup();
    const expense = {
      id: 'exp-3',
      description: 'Edge Case Diner',
      amount: 7.5,
      paidBy: [{ userId: 'u1', amount: 7.5 }],
      splitType: 'itemized' as const,
      splits: [{ userId: 'u1', amount: 7.5 }],
      receiptBreakdown: {
        items: [
          { id: 'i1', name: 'Meal', amount: 10, assignedTo: ['missing-user'] },
          { id: 'i2', name: 'Coupon', amount: -2.5, assignedTo: ['u1'] },
          { id: 'i3', name: 'BadAmt', amount: Number.NaN, assignedTo: 'u1' },
          { id: 'i4', name: 'BadAssign', amount: 0, assignedTo: { bad: true } },
        ],
        tax: Number.POSITIVE_INFINITY,
        taxSplitMode: 'proportional' as const,
        receiptTotal: 7.5,
      },
      createdAt: 2000,
    } as unknown as Expense;

    renderWithExpenses([expense]);
    const summary = screen.getByText('4 items · Tax & fees: 0.00');
    await user.click(summary);

    const lists = screen.getAllByRole('list');
    const breakdownList = lists[lists.length - 1];
    const rows = within(breakdownList).getAllByRole('listitem');
    expect(rows).toHaveLength(4);

    expect(within(rows[0]).getByText('Unknown')).toBeInTheDocument();
    expect(within(rows[0]).getByText('10.00')).toBeInTheDocument();

    expect(within(rows[1]).getByText('Coupon')).toBeInTheDocument();
    expect(within(rows[1]).getByText('-2.50')).toBeInTheDocument();

    expect(within(rows[2]).getByText('BadAmt')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Unassigned')).toBeInTheDocument();
    expect(within(rows[2]).getByText('0.00')).toBeInTheDocument();

    expect(within(rows[3]).getByText('BadAssign')).toBeInTheDocument();
    expect(within(rows[3]).getByText('Unassigned')).toBeInTheDocument();
    expect(within(rows[3]).getByText('0.00')).toBeInTheDocument();

    expect(within(breakdownList).queryByText('Tax & fees')).not.toBeInTheDocument();
  });

  it('displays currency badges and formats amounts using each expense currency', async () => {
    const user = userEvent.setup();
    const expenses: Expense[] = [
      {
        id: 'e-php',
        description: 'Jollibee',
        amount: 500,
        currency: 'PHP',
        paidBy: [{ userId: 'u1', amount: 500 }],
        splitType: 'itemized',
        splits: [
          { userId: 'u1', amount: 300 },
          { userId: 'u2', amount: 200 },
        ],
        receiptBreakdown: {
          items: [
            { id: 'i1', name: 'Chickenjoy', amount: 450, assignedTo: ['u1', 'u2'] },
          ],
          tax: 50,
          taxSplitMode: 'proportional',
          receiptTotal: 500,
        },
        createdAt: 1000,
      },
      {
        id: 'e-usd',
        description: 'Airport Lounge',
        amount: 40,
        currency: 'USD',
        paidBy: [{ userId: 'u2', amount: 40 }],
        splitType: 'equal',
        splits: [
          { userId: 'u1', amount: 20 },
          { userId: 'u2', amount: 20 },
        ],
        createdAt: 2000,
      },
    ];

    renderWithExpenses(expenses);
    expect(screen.getByText('USD')).toBeInTheDocument();
    expect(screen.getByText('$40.00')).toBeInTheDocument();
    expect(screen.getByText('PHP')).toBeInTheDocument();
    expect(screen.getByText('₱500.00')).toBeInTheDocument();

    const phpSummary = screen.getByText('1 item · Tax & fees: ₱50.00');
    await user.click(phpSummary);
    expect(screen.getByText('₱450.00')).toBeInTheDocument();
    expect(screen.getByText('₱50.00')).toBeInTheDocument();
  });
});
