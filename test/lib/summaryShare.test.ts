import { buildSummaryText, shareText } from '@/lib/summaryShare';
import { DebtSimplifier } from '@/lib/DebtSimplifier';
import type { Expense, Payment, User } from '@/lib/types';

const people: User[] = [
  { id: 'alex', name: 'Alex' },
  { id: 'sam', name: 'Sam' },
  { id: 'jordan', name: 'Jordan' },
];

function expense(
  id: string,
  amount: number,
  paidBy: { userId: string; amount: number }[],
  currency?: string
): Expense {
  const share = amount / people.length;
  return {
    id,
    description: id,
    amount,
    ...(currency ? { currency } : {}),
    paidBy,
    splitType: 'equal',
    splits: people.map(p => ({ userId: p.id, amount: share })),
    createdAt: 1,
  };
}

function summarize(expenses: Expense[], payments: Payment[] = [], defaultCurrency?: string) {
  return new DebtSimplifier().simplifyByCurrency(expenses, people, payments, defaultCurrency);
}

describe('buildSummaryText', () => {
  const baliTrip = [
    expense('Cooking class', 120, [{ userId: 'alex', amount: 120 }], 'USD'),
    expense('Scooter hire', 180, [{ userId: 'alex', amount: 180 }], 'USD'),
    expense(
      'Dinner',
      135,
      [
        { userId: 'sam', amount: 90 },
        { userId: 'jordan', amount: 45 },
      ],
      'USD'
    ),
  ];

  it('lists each debt and the total for a single-currency event', () => {
    const text = buildSummaryText('Bali Trip', summarize(baliTrip, [], 'USD'), people);
    const lines = text.split('\n');

    expect(lines[0]).toBe('Bali Trip: who owes whom');
    expect(lines[1]).toBe('');
    expect(lines.slice(2, -1).sort()).toEqual([
      'Jordan owes Alex $100.00',
      'Sam owes Alex $55.00',
    ]);
    expect(lines[lines.length - 1]).toBe('Total spent: $435.00');
  });

  it('shows what is still owed after a recorded payment', () => {
    const payments: Payment[] = [
      { id: 'p1', from: 'jordan', to: 'alex', amount: 100, currency: 'USD', createdAt: 2 },
    ];
    const text = buildSummaryText('Bali Trip', summarize(baliTrip, payments, 'USD'), people);

    expect(text).toContain('Sam owes Alex $55.00');
    expect(text).not.toContain('Jordan owes');
    expect(text).toContain('Total spent: $435.00');
  });

  it('says a fully paid event is settled', () => {
    const payments: Payment[] = [
      { id: 'p1', from: 'jordan', to: 'alex', amount: 100, currency: 'USD', createdAt: 2 },
      { id: 'p2', from: 'sam', to: 'alex', amount: 55, currency: 'USD', createdAt: 3 },
    ];
    const text = buildSummaryText('Bali Trip', summarize(baliTrip, payments, 'USD'), people);

    expect(text).toBe('Bali Trip: who owes whom\n\nAll settled up! 🎉\nTotal spent: $435.00');
  });

  it('gives each currency its own labelled block and never mixes them', () => {
    const expenses = [
      expense('Hotel', 300, [{ userId: 'alex', amount: 300 }], 'USD'),
      expense('Taxi', 900, [{ userId: 'sam', amount: 900 }], 'PHP'),
      expense('Snacks', 30, [{ userId: 'jordan', amount: 30 }]),
    ];
    const text = buildSummaryText('Manila', summarize(expenses, [], 'USD'), people);
    const [title, usd, php, untagged] = text.split('\n\n');

    expect(title).toBe('Manila: who owes whom');
    expect(usd.split('\n')[0]).toBe('USD');
    expect(usd).toContain('owes Alex $100.00');
    expect(usd).toContain('Total spent: $300.00');
    expect(usd).not.toContain('₱');
    expect(php.split('\n')[0]).toBe('PHP');
    expect(php).toContain('owes Sam ₱300.00');
    expect(php).toContain('Total spent: ₱900.00');
    expect(untagged.split('\n')[0]).toBe('No currency set');
    expect(untagged).toContain('owes Jordan 10.00');
    expect(untagged).toContain('Total spent: 30.00');
  });

  it('leaves out the total for a currency that only has a payment', () => {
    const payments: Payment[] = [
      { id: 'p1', from: 'sam', to: 'alex', amount: 20, currency: 'EUR', createdAt: 2 },
    ];
    const text = buildSummaryText('Trip', summarize([], payments), people);

    expect(text).toBe('Trip: who owes whom\n\nAlex owes Sam €20.00');
  });

  it('says there are no expenses, as the screen does, when payments cancel out', () => {
    const there: Payment = { id: 'p1', from: 'sam', to: 'alex', amount: 20, currency: 'EUR', createdAt: 2 };
    const back: Payment = { id: 'p2', from: 'alex', to: 'sam', amount: 20, currency: 'EUR', createdAt: 3 };

    expect(buildSummaryText('Trip', summarize([], [there, back]), people)).toBe(
      'Trip: who owes whom\n\nNo expenses to settle.'
    );

    const withUsd = [expense('Hotel', 300, [{ userId: 'alex', amount: 300 }], 'USD')];
    const blocks = buildSummaryText('Trip', summarize(withUsd, [there, back], 'USD'), people).split('\n\n');
    expect(blocks[2]).toBe('EUR\nNo expenses in EUR.');
  });

  it('names a person who is no longer in the event the way the screen does', () => {
    const groups = summarize([expense('Hotel', 300, [{ userId: 'alex', amount: 300 }], 'USD')], [], 'USD');
    const text = buildSummaryText('Trip', groups, people.filter(p => p.id !== 'sam'));

    expect(text).toContain('Unknown owes Alex $100.00');
    expect(text).toContain('Jordan owes Alex $100.00');
  });
});

describe('shareText', () => {
  const setNavigator = (key: 'share' | 'clipboard', value: unknown) =>
    Object.defineProperty(navigator, key, { configurable: true, value });

  afterEach(() => {
    setNavigator('share', undefined);
    setNavigator('clipboard', undefined);
  });

  it('uses the share sheet when the device has one', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    const writeText = jest.fn().mockResolvedValue(undefined);
    setNavigator('share', share);
    setNavigator('clipboard', { writeText });

    await expect(shareText('Bali Trip', 'the text')).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'Bali Trip', text: 'the text' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('does not copy when the user closes the share sheet', async () => {
    const abort = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const writeText = jest.fn().mockResolvedValue(undefined);
    setNavigator('share', jest.fn().mockRejectedValue(abort));
    setNavigator('clipboard', { writeText });

    await expect(shareText('Bali Trip', 'the text')).resolves.toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('does nothing when a share sheet is already open', async () => {
    const busy = Object.assign(new Error('busy'), { name: 'InvalidStateError' });
    const writeText = jest.fn().mockResolvedValue(undefined);
    setNavigator('share', jest.fn().mockRejectedValue(busy));
    setNavigator('clipboard', { writeText });

    await expect(shareText('Bali Trip', 'the text')).resolves.toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies instead when sharing fails', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    setNavigator('share', jest.fn().mockRejectedValue(new Error('not allowed')));
    setNavigator('clipboard', { writeText });

    await expect(shareText('Bali Trip', 'the text')).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('the text');
  });

  it('copies when there is no share sheet', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    setNavigator('clipboard', { writeText });

    await expect(shareText('Bali Trip', 'the text')).resolves.toBe('copied');
    expect(writeText).toHaveBeenCalledWith('the text');
  });

  it('reports failure when it can neither share nor copy', async () => {
    await expect(shareText('Bali Trip', 'the text')).resolves.toBe('failed');

    setNavigator('clipboard', { writeText: jest.fn().mockRejectedValue(new Error('denied')) });
    await expect(shareText('Bali Trip', 'the text')).resolves.toBe('failed');
  });
});
