import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import { PersonItemBreakdown } from '@/components/PersonItemBreakdown';
import { ItemizedSplitStrategy } from '@/lib/strategies/ItemizedSplitStrategy';
import type { AppState, Expense, Payment, ReceiptBreakdown, User } from '@/lib/types';

const itemized = new ItemizedSplitStrategy();

function renderWithState(
  participants: User[],
  expenses: Expense[],
  payments: Payment[] = []
) {
  const state: AppState = {
    events: [
      {
        id: 'evt-1',
        name: 'Weekend Trip',
        createdAt: 1000,
        participants,
        expenses,
        payments,
      },
    ],
    activeEventId: 'evt-1',
  };
  localStorage.setItem('settleit_state', JSON.stringify(state));
  return render(
    <AppProvider>
      <PersonItemBreakdown />
    </AppProvider>
  );
}

describe('PersonItemBreakdown', () => {
  const alice: User = { id: 'a', name: 'Alice' };
  const bob: User = { id: 'b', name: 'Bob' };
  const carol: User = { id: 'c', name: 'Carol' };

  beforeEach(() => {
    localStorage.clear();
  });

  it('renders nothing when there are no expenses', () => {
    const { container } = renderWithState([alice, bob], []);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders collapsed per-person summaries and hides Expand all for a single participant', () => {
    const expense: Expense = {
      id: 'e1',
      description: 'Solo Coffee',
      amount: 5.5,
      paidBy: [{ userId: 'a', amount: 5.5 }],
      splitType: 'equal',
      splits: [{ userId: 'a', amount: 5.5 }],
      createdAt: 1,
    };

    renderWithState([alice], [expense]);

    expect(screen.getByRole('heading', { name: 'Items by person' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Expand all' })).not.toBeInTheDocument();

    const summary = screen.getByText('Alice').closest('summary')!;
    const details = summary.closest('details')!;
    expect(details).not.toHaveAttribute('open');
    expect(within(summary).getByText('1 item')).toBeInTheDocument();
    expect(within(summary).getByText('5.50')).toBeInTheDocument();
  });

  it('expands a person to show itemized receipt rows, shared metadata, tax, non-itemized splits, and reconciliation footer', async () => {
    const user = userEvent.setup();
    const breakdown: ReceiptBreakdown = {
      items: [
        { id: 'i1', name: 'Pasta', amount: 60, assignedTo: ['a', 'b'] },
        { id: 'i2', name: 'Steak', amount: 40, assignedTo: ['b'] },
        { id: 'i3', name: '   ', amount: 10, assignedTo: ['a'] },
      ],
      tax: 11,
      taxSplitMode: 'proportional',
      receiptTotal: 121,
    };
    const itemizedSplits = itemized.calculate(121, ['a', 'b'], undefined, {
      receiptBreakdown: breakdown,
    });
    const expenses: Expense[] = [
      {
        id: 'e-item',
        description: 'Dinner Receipt',
        amount: 121,
        paidBy: [{ userId: 'b', amount: 121 }],
        splitType: 'itemized',
        splits: itemizedSplits,
        receiptBreakdown: breakdown,
        createdAt: 1,
      },
      {
        id: 'e-eq',
        description: 'Taxi',
        amount: 30,
        paidBy: [{ userId: 'b', amount: 30 }],
        splitType: 'equal',
        splits: [
          { userId: 'a', amount: 15 },
          { userId: 'b', amount: 15 },
        ],
        createdAt: 2,
      },
      {
        id: 'e-man',
        description: 'Parking',
        amount: 20,
        paidBy: [{ userId: 'b', amount: 20 }],
        splitType: 'manual',
        splits: [
          { userId: 'a', amount: 12 },
          { userId: 'b', amount: 8 },
        ],
        createdAt: 3,
      },
      {
        id: 'e-pct',
        description: 'Hotel',
        amount: 100,
        paidBy: [{ userId: 'b', amount: 100 }],
        splitType: 'percentage',
        splits: [
          { userId: 'a', amount: 33.33 },
          { userId: 'b', amount: 66.67 },
        ],
        splitPercentages: { a: 33.33, b: 66.67 },
        createdAt: 4,
      },
    ];
    const payments: Payment[] = [
      { id: 'p1', from: 'a', to: 'b', amount: 20, createdAt: 5 },
    ];

    renderWithState([alice, bob], expenses, payments);

    // Expand Alice
    const aliceSummary = screen.getByText('Alice').closest('summary')!;
    const aliceDetails = aliceSummary.closest('details')!;
    await user.click(aliceSummary);
    expect(aliceDetails).toHaveAttribute('open');

    // Non-itemized expenses
    expect(within(aliceDetails).getByText('Hotel')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('33.33% · 100.00')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Parking')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Manual share · 20.00')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Taxi')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Equal · 2 ways · 30.00')).toBeInTheDocument();

    // Itemized dinner receipt
    expect(within(aliceDetails).getByText('Dinner Receipt')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Pasta')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Split 2 ways · 60.00')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('30.00')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Unnamed item')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Tax & fees (Proportional)')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('4.00')).toBeInTheDocument();

    // Alice reconciliation footer: totalShare = 44 + 15 + 12 + 33.33 = 104.33; sent 20 -> owes 84.33
    expect(within(aliceDetails).getByText('Total share')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Payments sent')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('20.00')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Remaining balance')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Owes 84.33')).toBeInTheDocument();

    // Expand Bob to verify payer reconciliation footer
    const bobSummary = screen.getByText('Bob').closest('summary')!;
    const bobDetails = bobSummary.closest('details')!;
    await user.click(bobSummary);

    expect(within(bobDetails).getByText('Paid on expenses')).toBeInTheDocument();
    expect(within(bobDetails).getByText('271.00')).toBeInTheDocument();
    expect(within(bobDetails).getByText('Payments received')).toBeInTheDocument();
    expect(within(bobDetails).getByText('Owed 84.33')).toBeInTheDocument();
  });

  it('shows settled status, empty participant message, and payer with no assigned items', async () => {
    const user = userEvent.setup();
    const expenses: Expense[] = [
      {
        id: 'e1',
        description: 'Lunch',
        amount: 20,
        paidBy: [{ userId: 'a', amount: 20 }],
        splitType: 'manual',
        splits: [{ userId: 'b', amount: 20 }],
        createdAt: 1,
      },
    ];
    const payments: Payment[] = [
      { id: 'p1', from: 'b', to: 'a', amount: 20, createdAt: 2 },
    ];

    renderWithState([alice, bob, carol], expenses, payments);

    // Alice paid 20, has 0 items, received 20 -> Settled
    const aliceSummary = screen.getByText('Alice').closest('summary')!;
    const aliceDetails = aliceSummary.closest('details')!;
    expect(within(aliceSummary).getByText('No items')).toBeInTheDocument();
    await user.click(aliceSummary);
    expect(within(aliceDetails).getByText('No items assigned to this person yet.')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Paid on expenses')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Payments received')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Settled')).toBeInTheDocument();

    // Carol has no items and no reconciliation
    const carolSummary = screen.getByText('Carol').closest('summary')!;
    const carolDetails = carolSummary.closest('details')!;
    await user.click(carolSummary);
    expect(within(carolDetails).getByText('No items assigned to this person yet.')).toBeInTheDocument();
    expect(within(carolDetails).queryByText('Total share')).not.toBeInTheDocument();
  });

  it('syncs Expand all / Collapse all button and aria-expanded with manual toggles', async () => {
    const user = userEvent.setup();
    const expense: Expense = {
      id: 'e1',
      description: 'Groceries',
      amount: 40,
      paidBy: [{ userId: 'a', amount: 40 }],
      splitType: 'equal',
      splits: [
        { userId: 'a', amount: 20 },
        { userId: 'b', amount: 20 },
      ],
      createdAt: 1,
    };

    renderWithState([alice, bob], [expense]);

    const toggleAllBtn = screen.getByRole('button', { name: 'Expand all' });
    expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'false');

    const aliceDetails = screen.getByText('Alice').closest('details')!;
    const bobDetails = screen.getByText('Bob').closest('details')!;

    await user.click(toggleAllBtn);
    expect(aliceDetails).toHaveAttribute('open');
    expect(bobDetails).toHaveAttribute('open');
    expect(toggleAllBtn).toHaveTextContent('Collapse all');
    expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'true');

    // Manually closing one item reverts the button to Expand all
    await user.click(screen.getByText('Alice').closest('summary')!);
    expect(aliceDetails).not.toHaveAttribute('open');
    expect(bobDetails).toHaveAttribute('open');
    expect(toggleAllBtn).toHaveTextContent('Expand all');
    expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'false');

    // Opening the remaining item marks it Collapse all again
    await user.click(screen.getByText('Alice').closest('summary')!);
    expect(toggleAllBtn).toHaveTextContent('Collapse all');
    expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'true');

    // Collapse all closes every panel
    await user.click(toggleAllBtn);
    expect(aliceDetails).not.toHaveAttribute('open');
    expect(bobDetails).not.toHaveAttribute('open');
    expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'false');
  });

  it('displays unknown participant label for orphan userIds and itemized fallback / adjustment lines', async () => {
    const user = userEvent.setup();
    const expenses = [
      {
        id: 'e-fallback',
        description: 'Manualized Receipt',
        amount: 25,
        paidBy: [{ userId: 'orphan-id', amount: 25 }],
        splitType: 'itemized',
        splits: [{ userId: 'orphan-id', amount: 25 }],
        createdAt: 1,
      },
      {
        id: 'e-adjust',
        description: 'Drifted Receipt',
        amount: 12,
        paidBy: [{ userId: 'a', amount: 12 }],
        splitType: 'itemized',
        splits: [{ userId: 'a', amount: 12 }],
        receiptBreakdown: {
          items: [{ id: 'i1', name: 'Soup', amount: 10, assignedTo: ['a'] }],
          tax: 0,
          taxSplitMode: 'equal',
          receiptTotal: 10,
        },
        createdAt: 2,
      },
    ] as Expense[];

    renderWithState([alice], expenses);

    const orphanSummary = screen.getByText('Unknown').closest('summary')!;
    const orphanDetails = orphanSummary.closest('details')!;
    await user.click(orphanSummary);
    expect(within(orphanDetails).getByText('Manualized Receipt')).toBeInTheDocument();
    expect(within(orphanDetails).getByText('Itemized share')).toBeInTheDocument();

    const aliceSummary = screen.getByText('Alice').closest('summary')!;
    const aliceDetails = aliceSummary.closest('details')!;
    await user.click(aliceSummary);
    expect(within(aliceDetails).getByText('Split adjustment')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('2.00')).toBeInTheDocument();
  });

  it('resets open state when expenses clear and repopulate, or when a participant is removed and re-added', async () => {
    const user = userEvent.setup();
    const { useApp } = await import('@/contexts/AppContext');

    function Harness() {
      const { addParticipant, removeParticipant, addExpense, removeExpense, expenses } = useApp();
      return (
        <div>
          <button type="button" onClick={() => addParticipant('Bob')}>Add Bob</button>
          <button type="button" onClick={() => removeParticipant('b')}>Remove Bob</button>
          <button
            type="button"
            onClick={() =>
              addExpense({
                description: 'Snack',
                amount: 10,
                paidBy: [{ userId: 'a', amount: 10 }],
                splitType: 'equal',
                participantIds: ['a', 'b'],
              })
            }
          >
            Seed Expense
          </button>
          <button
            type="button"
            onClick={() => {
              for (const ex of expenses) removeExpense(ex.id);
            }}
          >
            Clear Expenses
          </button>
          <PersonItemBreakdown />
        </div>
      );
    }

    const state: AppState = {
      events: [
        {
          id: 'evt-1',
          name: 'Trip',
          createdAt: 1,
          participants: [alice, bob],
          expenses: [
            {
              id: 'e1',
              description: 'Tea',
              amount: 20,
              paidBy: [{ userId: 'a', amount: 20 }],
              splitType: 'equal',
              splits: [
                { userId: 'a', amount: 10 },
                { userId: 'b', amount: 10 },
              ],
              createdAt: 1,
            },
          ],
          payments: [],
        },
      ],
      activeEventId: 'evt-1',
    };
    localStorage.setItem('settleit_state', JSON.stringify(state));
    render(
      <AppProvider>
        <Harness />
      </AppProvider>
    );

    const toggleAllBtn = screen.getByRole('button', { name: 'Expand all' });
    await user.click(toggleAllBtn);
    expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'true');
    expect(toggleAllBtn).toHaveTextContent('Collapse all');

    // Clear expenses -> component hides; repopulate -> starts collapsed in sync
    await user.click(screen.getByRole('button', { name: 'Clear Expenses' }));
    expect(screen.queryByRole('heading', { name: 'Items by person' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Seed Expense' }));
    const restoredBtn = screen.getByRole('button', { name: 'Expand all' });
    expect(restoredBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Alice').closest('details')).not.toHaveAttribute('open');
    expect(screen.getByText('Bob').closest('details')).not.toHaveAttribute('open');

    // Expand all, then remove Bob and re-add Bob (different ID) -> new Bob starts closed
    await user.click(restoredBtn);
    expect(screen.getByRole('button', { name: 'Collapse all' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'Remove Bob' }));
    expect(screen.queryByRole('button', { name: /all$/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add Bob' }));
    expect(screen.getByRole('button', { name: 'Expand all' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('prunes stale open state when the exact same userId is removed and later restored, and links aria-controls', async () => {
    const user = userEvent.setup();
    const { useApp } = await import('@/contexts/AppContext');

    function SameIdHarness() {
      const { activeEvent, addExpense, removeExpense, expenses } = useApp();
      return (
        <div>
          <button
            type="button"
            onClick={() => {
              const ghostExpense = expenses.find(ex => ex.description === 'Ghost Share');
              if (ghostExpense) removeExpense(ghostExpense.id);
            }}
          >
            Drop Ghost
          </button>
          <button
            type="button"
            onClick={() =>
              addExpense({
                description: 'Ghost Share',
                amount: 10,
                paidBy: [{ userId: 'a', amount: 10 }],
                splitType: 'equal',
                participantIds: ['a', 'ghost id'],
              })
            }
          >
            Restore Ghost
          </button>
          <PersonItemBreakdown key={activeEvent?.id ?? 'none'} />
        </div>
      );
    }

    const state: AppState = {
      events: [
        {
          id: 'evt-1',
          name: 'Trip',
          createdAt: 1,
          participants: [alice],
          expenses: [
            {
              id: 'e-base',
              description: 'Tea',
              amount: 10,
              paidBy: [{ userId: 'a', amount: 10 }],
              splitType: 'equal',
              splits: [{ userId: 'a', amount: 10 }],
              createdAt: 1,
            },
            {
              id: 'e-ghost',
              description: 'Ghost Share',
              amount: 10,
              paidBy: [{ userId: 'a', amount: 10 }],
              splitType: 'equal',
              splits: [
                { userId: 'a', amount: 5 },
                { userId: 'ghost id', amount: 5 },
              ],
              createdAt: 2,
            },
          ],
          payments: [],
        },
      ],
      activeEventId: 'evt-1',
    };
    localStorage.setItem('settleit_state', JSON.stringify(state));
    render(
      <AppProvider>
        <SameIdHarness />
      </AppProvider>
    );

    const toggleAllBtn = screen.getByRole('button', { name: 'Expand all' });
    const aliceDetails = screen.getByText('Alice').closest('details')!;
    const ghostDetails = screen.getByText('Unknown').closest('details')!;
    expect(aliceDetails.id).not.toMatch(/\s/);
    expect(ghostDetails.id).not.toMatch(/\s/);
    expect(ghostDetails.id).not.toContain('ghost');
    expect(toggleAllBtn.getAttribute('aria-controls')?.split(/\s+/)).toEqual([
      aliceDetails.id,
      ghostDetails.id,
    ]);

    await user.click(toggleAllBtn);
    expect(aliceDetails).toHaveAttribute('open');
    expect(ghostDetails).toHaveAttribute('open');
    expect(toggleAllBtn).toHaveAttribute('aria-expanded', 'true');

    // Remove 'ghost id' -> Alice remains open; restore same 'ghost id' -> starts closed in sync
    await user.click(screen.getByRole('button', { name: 'Drop Ghost' }));
    expect(screen.queryByText('Unknown')).not.toBeInTheDocument();
    expect(screen.getByText('Alice').closest('details')).toHaveAttribute('open');

    await user.click(screen.getByRole('button', { name: 'Restore Ghost' }));
    const restoredGhostDetails = screen.getByText('Unknown').closest('details')!;
    expect(restoredGhostDetails).not.toHaveAttribute('open');
    const restoredToggleAll = screen.getByRole('button', { name: 'Expand all' });
    expect(restoredToggleAll).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders negative adjustment lines and negative paidBy reconciliation rows', async () => {
    const user = userEvent.setup();
    const expenses: Expense[] = [
      {
        id: 'e-neg-adj',
        description: 'Drifted Receipt',
        amount: 9.99,
        paidBy: [{ userId: 'a', amount: -5 }],
        splitType: 'itemized',
        splits: [{ userId: 'a', amount: 9.99 }],
        receiptBreakdown: {
          items: [{ id: 'i1', name: 'Soup', amount: 10, assignedTo: ['a'] }],
          tax: 0,
          taxSplitMode: 'equal',
          receiptTotal: 10,
        },
        createdAt: 1,
      },
    ];

    renderWithState([alice], expenses);

    const aliceSummary = screen.getByText('Alice').closest('summary')!;
    const aliceDetails = aliceSummary.closest('details')!;
    await user.click(aliceSummary);

    expect(within(aliceDetails).getByText('Split adjustment')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('-0.01')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Paid on expenses')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('-5.00')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Remaining balance')).toBeInTheDocument();
    expect(within(aliceDetails).getByText('Owes 14.99')).toBeInTheDocument();
  });

  it('keeps PHP and USD breakdowns separated with unique heading IDs and supports embedded h4 mode', async () => {
    const user = userEvent.setup();
    const expenses: Expense[] = [
      {
        id: 'e-php',
        description: 'Manila Dinner',
        amount: 1000,
        currency: 'PHP',
        paidBy: [{ userId: 'a', amount: 1000 }],
        splitType: 'equal',
        splits: [
          { userId: 'a', amount: 500 },
          { userId: 'b', amount: 500 },
        ],
        createdAt: 1,
      },
      {
        id: 'e-usd',
        description: 'Hotel',
        amount: 100,
        currency: 'USD',
        paidBy: [{ userId: 'b', amount: 100 }],
        splitType: 'equal',
        splits: [
          { userId: 'a', amount: 50 },
          { userId: 'b', amount: 50 },
        ],
        createdAt: 2,
      },
    ];

    const { unmount } = renderWithState([alice, bob], expenses);

    const headings = screen.getAllByRole('heading', { level: 2, name: /Items by person/i });
    expect(headings).toHaveLength(2);
    expect(headings[0].id).not.toBe(headings[1].id);

    const phpRegion = screen.getByRole('region', { name: /Items by person.*PHP/i });
    const usdRegion = screen.getByRole('region', { name: /Items by person.*USD/i });

    const phpAliceSummary = within(phpRegion).getByText('Alice').closest('summary')!;
    expect(within(phpAliceSummary).getByText('₱500.00')).toBeInTheDocument();
    await user.click(phpAliceSummary);
    expect(within(phpRegion).getByText('Owed ₱500.00')).toBeInTheDocument();

    const usdAliceSummary = within(usdRegion).getByText('Alice').closest('summary')!;
    expect(within(usdAliceSummary).getByText('$50.00')).toBeInTheDocument();
    await user.click(usdAliceSummary);
    expect(within(usdAliceSummary.closest('details')!).getByText('Total share')).toBeInTheDocument();
    expect(within(usdAliceSummary.closest('details')!).queryByText('Paid on expenses')).not.toBeInTheDocument();

    const usdBobSummary = within(usdRegion).getByText('Bob').closest('summary')!;
    await user.click(usdBobSummary);
    expect(within(usdRegion).getByText('Owed $50.00')).toBeInTheDocument();

    unmount();

    const state: AppState = {
      events: [
        {
          id: 'evt-emb',
          name: 'Trip',
          defaultCurrency: 'PHP',
          createdAt: 1,
          participants: [alice, bob],
          expenses,
          payments: [],
        },
      ],
      activeEventId: 'evt-emb',
    };
    localStorage.setItem('settleit_state', JSON.stringify(state));
    render(
      <AppProvider>
        <PersonItemBreakdown currency="USD" embedded />
      </AppProvider>
    );

    expect(screen.getByRole('heading', { level: 4, name: 'Items by person' })).toBeInTheDocument();
    expect(
      screen.getAllByText('$50.00', { selector: '.person-breakdown-total' })
    ).toHaveLength(2);
    expect(screen.queryByText(/₱/)).not.toBeInTheDocument();
  });
});
