import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import { DebtSummary } from '@/components/DebtSummary';
import type { AppState, Event, Expense, Payment } from '@/lib/types';

function renderWithEvent(event: Event) {
  const state: AppState = {
    events: [event],
    activeEventId: event.id,
  };
  localStorage.setItem('settleit_state', JSON.stringify(state));
  return render(
    <AppProvider>
      <DebtSummary />
    </AppProvider>
  );
}

describe('DebtSummary', () => {
  const participants = [
    { id: 'u1', name: 'Alice' },
    { id: 'u2', name: 'Bob' },
  ];

  beforeEach(() => {
    localStorage.clear();
  });

  it('renders separate currency summary cards without cross-currency netting and records currency-scoped payments', async () => {
    const user = userEvent.setup();
    const expenses: Expense[] = [
      {
        id: 'e-php',
        description: 'Manila Dinner',
        amount: 1000,
        currency: 'PHP',
        paidBy: [{ userId: 'u1', amount: 1000 }],
        splitType: 'equal',
        splits: [
          { userId: 'u1', amount: 500 },
          { userId: 'u2', amount: 500 },
        ],
        createdAt: 1,
      },
      {
        id: 'e-usd',
        description: 'Airport Hotel',
        amount: 100,
        currency: 'USD',
        paidBy: [{ userId: 'u2', amount: 100 }],
        splitType: 'equal',
        splits: [
          { userId: 'u1', amount: 50 },
          { userId: 'u2', amount: 50 },
        ],
        createdAt: 2,
      },
    ];

    renderWithEvent({
      id: 'evt-multi',
      name: 'International Trip',
      defaultCurrency: 'PHP',
      createdAt: 1,
      participants,
      expenses,
      payments: [],
    });

    expect(screen.getByText('2 currencies')).toBeInTheDocument();

    const phpRegion = screen.getByRole('region', { name: /PHP.*Philippine Peso/i });
    const usdRegion = screen.getByRole('region', { name: /USD.*US Dollar/i });

    expect(within(phpRegion).getByText('₱1000.00', { selector: '.total-value' })).toBeInTheDocument();
    expect(within(phpRegion).getByText('₱500.00', { selector: '.debt-amount' })).toBeInTheDocument();
    expect(within(phpRegion).getByRole('heading', { level: 4, name: 'Items by person' })).toBeInTheDocument();

    expect(within(usdRegion).getByText('$100.00', { selector: '.total-value' })).toBeInTheDocument();
    expect(within(usdRegion).getByText('$50.00', { selector: '.debt-amount' })).toBeInTheDocument();
    expect(within(usdRegion).getByRole('heading', { level: 4, name: 'Items by person' })).toBeInTheDocument();

    // Unique accessible names for Settle up buttons across currencies
    const phpSettleBtn = screen.getByRole('button', { name: 'Settle up (PHP): Bob to Alice' });
    const usdSettleBtn = screen.getByRole('button', { name: 'Settle up (USD): Alice to Bob' });
    expect(phpSettleBtn).toBeInTheDocument();
    expect(usdSettleBtn).toBeInTheDocument();

    // Record a full PHP settlement; USD debt must remain untouched!
    await user.click(phpSettleBtn);
    expect(screen.getByRole('dialog', { name: 'Record a payment (PHP)' })).toBeInTheDocument();
    expect(screen.getByLabelText('Amount (PHP)')).toHaveValue(500);
    await user.click(screen.getByRole('button', { name: 'Record payment' }));

    const stored = JSON.parse(localStorage.getItem('settleit_state') || '{}') as AppState;
    expect(stored.events[0].payments).toHaveLength(1);
    expect(stored.events[0].payments[0].currency).toBe('PHP');
    expect(stored.events[0].payments[0].amount).toBe(500);

    expect(within(phpRegion).getByText('All settled up! 🎉')).toBeInTheDocument();
    expect(
      within(phpRegion).getByRole('button', { name: 'Delete payment: Bob to Alice (₱500.00)' })
    ).toBeInTheDocument();
    expect(within(usdRegion).getByText('$50.00', { selector: '.debt-amount' })).toBeInTheDocument();
  });

  it('keeps legacy untagged expenses separated from named currencies', () => {
    const expenses: Expense[] = [
      {
        id: 'e-legacy',
        description: 'Old Receipt',
        amount: 40,
        paidBy: [{ userId: 'u1', amount: 40 }],
        splitType: 'equal',
        splits: [
          { userId: 'u1', amount: 20 },
          { userId: 'u2', amount: 20 },
        ],
        createdAt: 1,
      },
      {
        id: 'e-usd',
        description: 'Coffee',
        amount: 10,
        currency: 'USD',
        paidBy: [{ userId: 'u1', amount: 10 }],
        splitType: 'equal',
        splits: [
          { userId: 'u1', amount: 5 },
          { userId: 'u2', amount: 5 },
        ],
        createdAt: 2,
      },
    ];

    renderWithEvent({
      id: 'evt-mixed',
      name: 'Mixed',
      createdAt: 1,
      participants,
      expenses,
      payments: [],
    });

    const usdRegion = screen.getByRole('region', { name: /USD.*US Dollar/i });
    const otherRegion = screen.getByRole('region', { name: /Other.*No currency set/i });

    expect(within(usdRegion).getByText('$10.00', { selector: '.total-value' })).toBeInTheDocument();
    expect(within(otherRegion).getByText('40.00', { selector: '.total-value' })).toBeInTheDocument();
    expect(within(otherRegion).getByText('20.00', { selector: '.debt-amount' })).toBeInTheDocument();
  });

  it('shows an orphan payment in a currency with zero expenses as money owed back, and lets it be deleted', async () => {
    const user = userEvent.setup();
    const payments: Payment[] = [
      { id: 'p-jpy', from: 'u2', to: 'u1', amount: 1500, currency: 'JPY', createdAt: 2 },
    ];
    const expenses: Expense[] = [
      {
        id: 'e-php',
        description: 'Lunch',
        amount: 500,
        currency: 'PHP',
        paidBy: [{ userId: 'u1', amount: 500 }],
        splitType: 'equal',
        splits: [
          { userId: 'u1', amount: 250 },
          { userId: 'u2', amount: 250 },
        ],
        createdAt: 1,
      },
    ];

    renderWithEvent({
      id: 'evt-orphan',
      name: 'Trip',
      defaultCurrency: 'PHP',
      createdAt: 1,
      participants,
      expenses,
      payments,
    });

    const jpyRegion = screen.getByRole('region', { name: /JPY.*Japanese Yen/i });
    // Bob paid Alice 1500 JPY with nothing to settle, so Alice owes it back.
    expect(
      within(jpyRegion).getByRole('button', { name: 'Settle up (JPY): Alice to Bob' })
    ).toBeInTheDocument();
    const deleteBtn = within(jpyRegion).getByRole('button', {
      name: 'Delete payment: Bob to Alice (¥1500.00)',
    });
    await user.click(deleteBtn);
    await user.click(screen.getByRole('button', { name: 'Delete payment' }));

    expect(screen.queryByRole('region', { name: /JPY/i })).not.toBeInTheDocument();
    expect(screen.getByText('₱500.00')).toBeInTheDocument();
  });

  it('rejects a zero payment with a message, rounds to cents, and shows the saved note', async () => {
    const user = userEvent.setup();
    renderWithEvent({
      id: 'evt-note',
      name: 'Trip',
      createdAt: 1,
      participants,
      expenses: [
        {
          id: 'e1',
          description: 'Lunch',
          amount: 100,
          paidBy: [{ userId: 'u1', amount: 100 }],
          splitType: 'equal',
          splits: [
            { userId: 'u1', amount: 50 },
            { userId: 'u2', amount: 50 },
          ],
          createdAt: 1,
        },
      ],
      payments: [],
    });

    await user.click(screen.getByRole('button', { name: 'Settle up: Bob to Alice' }));
    const amountInput = screen.getByLabelText('Amount');
    await user.clear(amountInput);
    await user.type(amountInput, '0.001');
    await user.click(screen.getByRole('button', { name: 'Record payment' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount greater than zero.');

    await user.clear(amountInput);
    await user.type(amountInput, '20.004');
    await user.type(screen.getByLabelText('Note (optional)'), 'cash');
    await user.click(screen.getByRole('button', { name: 'Record payment' }));

    expect(screen.getByText('cash')).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem('settleit_state')!) as AppState;
    expect(stored.events[0].payments[0]).toMatchObject({ amount: 20, note: 'cash' });
  });

  it('renders a single summary card with optional currency badge for single-currency and legacy events', () => {
    const { unmount } = renderWithEvent({
      id: 'evt-php',
      name: 'Boracay',
      defaultCurrency: 'PHP',
      createdAt: 1,
      participants,
      expenses: [
        {
          id: 'e1',
          description: 'Boat',
          amount: 800,
          currency: 'PHP',
          paidBy: [{ userId: 'u1', amount: 800 }],
          splitType: 'equal',
          splits: [
            { userId: 'u1', amount: 400 },
            { userId: 'u2', amount: 400 },
          ],
          createdAt: 1,
        },
      ],
      payments: [],
    });

    expect(screen.getByText('PHP')).toBeInTheDocument();
    expect(screen.getByText('₱800.00')).toBeInTheDocument();
    unmount();

    renderWithEvent({
      id: 'evt-legacy',
      name: 'Old Event',
      createdAt: 1,
      participants,
      expenses: [
        {
          id: 'e2',
          description: 'Dinner',
          amount: 60,
          paidBy: [{ userId: 'u1', amount: 60 }],
          splitType: 'equal',
          splits: [
            { userId: 'u1', amount: 30 },
            { userId: 'u2', amount: 30 },
          ],
          createdAt: 1,
        },
      ],
      payments: [],
    });

    expect(screen.getByText('60.00')).toBeInTheDocument();
    expect(screen.queryByText('PHP')).not.toBeInTheDocument();
  });

  describe('Share summary', () => {
    const dinnerEvent: Event = {
      id: 'evt-share',
      name: 'Boracay',
      defaultCurrency: 'PHP',
      createdAt: 1,
      participants,
      expenses: [
        {
          id: 'e1',
          description: 'Boat',
          amount: 800,
          currency: 'PHP',
          paidBy: [{ userId: 'u1', amount: 800 }],
          splitType: 'equal',
          splits: [
            { userId: 'u1', amount: 400 },
            { userId: 'u2', amount: 400 },
          ],
          createdAt: 1,
        },
      ],
      payments: [],
    };
    const expectedText = 'Boracay: who owes whom\n\nBob owes Alice ₱400.00\nTotal spent: ₱800.00';

    afterEach(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    });

    it('is not offered while the event has nothing to settle', () => {
      renderWithEvent({ ...dinnerEvent, expenses: [] });

      expect(screen.queryByRole('button', { name: 'Share summary' })).not.toBeInTheDocument();
    });

    it('hands the who-owes-whom text to the share sheet without a copied notice', async () => {
      const user = userEvent.setup();
      const share = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', { configurable: true, value: share });
      renderWithEvent(dinnerEvent);

      await user.click(screen.getByRole('button', { name: 'Share summary' }));

      expect(share).toHaveBeenCalledWith({ title: 'Boracay', text: expectedText });
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(await navigator.clipboard.readText()).toBe('');
    });

    it('shows no notice and copies nothing when the share sheet is closed', async () => {
      const user = userEvent.setup();
      const abort = Object.assign(new Error('cancelled'), { name: 'AbortError' });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: jest.fn().mockRejectedValue(abort),
      });
      renderWithEvent(dinnerEvent);

      await user.click(screen.getByRole('button', { name: 'Share summary' }));

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(await navigator.clipboard.readText()).toBe('');
    });

    it('copies the text where there is no share sheet, and drops the notice for good once the summary changes', async () => {
      const user = userEvent.setup();
      renderWithEvent(dinnerEvent);

      await user.click(screen.getByRole('button', { name: 'Share summary' }));

      expect(await screen.findByRole('status')).toHaveTextContent(
        'Summary copied. Paste it into your group chat.'
      );
      expect(await navigator.clipboard.readText()).toBe(expectedText);

      await user.click(screen.getByRole('button', { name: 'Settle up (PHP): Bob to Alice' }));
      await user.click(screen.getByRole('button', { name: 'Record payment' }));

      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Share summary' })).toBeInTheDocument();

      // Undoing the payment brings back the same text, but not the old notice.
      await user.click(screen.getByRole('button', { name: /^Delete payment: Bob to Alice/ }));
      await user.click(screen.getByRole('button', { name: 'Delete payment' }));

      expect(screen.getByRole('button', { name: 'Settle up (PHP): Bob to Alice' })).toBeInTheDocument();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('shows the text to copy by hand when the device can neither share nor copy', async () => {
      const user = userEvent.setup();
      renderWithEvent(dinnerEvent);
      jest.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));

      await user.click(screen.getByRole('button', { name: 'Share summary' }));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This browser would not share or copy it. Select the text below and copy it yourself.'
      );
      const manual = screen.getByRole('textbox', { name: 'Summary text' }) as HTMLTextAreaElement;
      expect(manual).toHaveValue(expectedText);
      expect(manual).toHaveAttribute('readonly');

      await user.click(manual);
      expect(manual.selectionStart).toBe(0);
      expect(manual.selectionEnd).toBe(expectedText.length);
    });

    it('shares every currency of a multi-currency event from one button', async () => {
      const user = userEvent.setup();
      const share = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', { configurable: true, value: share });
      renderWithEvent({
        ...dinnerEvent,
        expenses: [
          ...dinnerEvent.expenses,
          {
            id: 'e2',
            description: 'Hotel',
            amount: 100,
            currency: 'USD',
            paidBy: [{ userId: 'u2', amount: 100 }],
            splitType: 'equal',
            splits: [
              { userId: 'u1', amount: 50 },
              { userId: 'u2', amount: 50 },
            ],
            createdAt: 2,
          },
        ],
      });

      const buttons = screen.getAllByRole('button', { name: 'Share summary' });
      expect(buttons).toHaveLength(1);
      await user.click(buttons[0]);

      expect(share).toHaveBeenCalledWith({
        title: 'Boracay',
        text:
          'Boracay: who owes whom\n\n' +
          'PHP\nBob owes Alice ₱400.00\nTotal spent: ₱800.00\n\n' +
          'USD\nAlice owes Bob $50.00\nTotal spent: $100.00',
      });
    });
  });
});
