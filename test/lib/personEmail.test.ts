import { buildMailtoUrl, buildPersonSummaryText, normalizeEmail } from '@/lib/personEmail';
import { DebtSimplifier } from '@/lib/DebtSimplifier';
import type { Expense, Payment, User } from '@/lib/types';

const alex: User = { id: 'alex', name: 'Alex' };
const sam: User = { id: 'sam', name: 'Sam' };
const jordan: User = { id: 'jordan', name: 'Jordan' };
const people: User[] = [alex, sam, jordan];

function expense(
  id: string,
  amount: number,
  paidBy: { userId: string; amount: number }[],
  currency?: string,
  among: User[] = people
): Expense {
  return {
    id,
    description: id,
    amount,
    ...(currency ? { currency } : {}),
    paidBy,
    splitType: 'equal',
    splits: among.map(p => ({ userId: p.id, amount: amount / among.length })),
    createdAt: 1,
  };
}

function summarize(expenses: Expense[], payments: Payment[] = [], defaultCurrency?: string) {
  return new DebtSimplifier().simplifyByCurrency(expenses, people, payments, defaultCurrency);
}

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

describe('normalizeEmail', () => {
  it('accepts an address and trims the spaces around it', () => {
    expect(normalizeEmail('  sam@example.com ')).toBe('sam@example.com');
    expect(normalizeEmail('\ufeffsam@example.com\n')).toBe('sam@example.com');
    expect(normalizeEmail('sam+trip@mail.example.co')).toBe('sam+trip@mail.example.co');
    for (const ok of [
      'First.Last@Example.COM',
      "o'brien-99_x@sub.mail-host.example.technology",
      'a@b.co',
      '用户@例子.公司',
    ]) {
      expect(normalizeEmail(ok)).toBe(ok);
    }
  });

  it('rejects anything that is not one plain address', () => {
    for (const bad of ['', '   ', 'sam', 'sam@', 'sam@example', '@example.com', 'sam @example.com', 'a@b.c, d@e.f', 42, null, undefined]) {
      expect(normalizeEmail(bad)).toBeUndefined();
    }
    expect(normalizeEmail(`${'a'.repeat(250)}@x.co`)).toBeUndefined();
  });

  it('rejects display names, lists and other mail-header syntax', () => {
    for (const bad of [
      'Bob<evil@evil.co>',
      '"x"<e@e.co>',
      'a@b.co,c',
      'a@b.co;x',
      'a@b.co,c@d.co',
      'bob@company.com.',
      'bob(work)@company.com',
      'bob@company.com?cc=evil@evil.co',
      'a\\b@c.co',
      'mailto:a@b.co',
      'a@b.co#frag',
      'a@b.co/x',
      'a%40b@c.co',
      'a@b..co',
      'a@.b.co',
      'a\u0000@b.co',
      'a@b.co\u200b',
      'a\ud800@b.co',
      // Other invisible characters: word joiner, soft hyphen, direction marks
      // and overrides, a C1 control.
      'a\u2060@b.co',
      'a\u00ad@b.co',
      'a\u200e@b.co',
      'a@b.co\u202e',
      'a\u2066@b.co',
      'a\u0085@b.co',
    ]) {
      expect(normalizeEmail(bad)).toBeUndefined();
    }
  });
});

describe('buildPersonSummaryText', () => {
  it('tells a person who owes money their share, what they paid and whom to pay', () => {
    const text = buildPersonSummaryText('Bali Trip', sam, summarize(baliTrip, [], 'USD'), people);

    expect(text).toBe(
      [
        'Hi Sam,',
        '',
        'Here is your summary for Bali Trip.',
        '',
        'Your share: $145.00',
        'You paid: $90.00',
        'You owe Alex $55.00',
      ].join('\n')
    );
  });

  it('tells a person who is owed money who owes them, and leaves the others out', () => {
    const text = buildPersonSummaryText('Bali Trip', alex, summarize(baliTrip, [], 'USD'), people);
    const lines = text.split('\n');

    expect(lines).toContain('Your share: $145.00');
    expect(lines).toContain('You paid: $300.00');
    expect(lines).toContain('Sam owes you $55.00');
    expect(lines).toContain('Jordan owes you $100.00');
    expect(text).not.toContain('You owe');
  });

  it('counts recorded payments and says when the person is settled', () => {
    const payments: Payment[] = [
      { id: 'p1', from: 'sam', to: 'alex', amount: 55, currency: 'USD', createdAt: 2 },
    ];
    const groups = summarize(baliTrip, payments, 'USD');

    expect(buildPersonSummaryText('Bali Trip', sam, groups, people).split('\n').slice(4)).toEqual([
      'Your share: $145.00',
      'You paid: $90.00',
      'Payments you sent: $55.00',
      'You are settled up.',
    ]);

    const forAlex = buildPersonSummaryText('Bali Trip', alex, groups, people).split('\n');
    expect(forAlex).toContain('Payments you received: $55.00');
    expect(forAlex).toContain('Jordan owes you $100.00');
    expect(forAlex).not.toContain('Sam owes you $55.00');
  });

  it('gives each currency the person is part of its own labelled block', () => {
    const expenses = [
      expense('Hotel', 300, [{ userId: 'alex', amount: 300 }], 'USD'),
      expense('Taxi', 900, [{ userId: 'sam', amount: 900 }], 'PHP', [alex, sam]),
      expense('Snacks', 30, [{ userId: 'jordan', amount: 30 }]),
    ];
    const groups = summarize(expenses, [], 'USD');

    const samBlocks = buildPersonSummaryText('Manila', sam, groups, people).split('\n\n').slice(2);
    expect(samBlocks).toEqual([
      'USD\nYour share: $100.00\nYou owe Alex $100.00',
      'PHP\nYour share: ₱450.00\nYou paid: ₱900.00\nAlex owes you ₱450.00',
      'No currency set\nYour share: 10.00\nYou owe Jordan 10.00',
    ]);

    // Jordan had no part in the taxi, so PHP is not mentioned to Jordan at all.
    const forJordan = buildPersonSummaryText('Manila', jordan, groups, people);
    expect(forJordan).not.toContain('PHP');
    expect(forJordan).not.toContain('₱');
    expect(forJordan).toContain('USD\nYour share: $100.00\nYou owe Alex $100.00');
  });

  it('says so when the person has nothing to pay or collect', () => {
    const onlyTwo = [expense('Taxi', 900, [{ userId: 'sam', amount: 900 }], 'PHP', [alex, sam])];
    const text = buildPersonSummaryText('Manila', jordan, summarize(onlyTwo, [], 'PHP'), people);

    expect(text).toBe(
      'Hi Jordan,\n\nHere is your summary for Manila.\n\nYou have nothing to pay or collect.'
    );
  });

  it('names someone who left the event the way the screen does', () => {
    const groups = summarize(baliTrip, [], 'USD');
    const text = buildPersonSummaryText('Bali Trip', sam, groups, [sam, jordan]);

    expect(text).toContain('You owe Unknown $55.00');
  });
});

describe('buildMailtoUrl', () => {
  it('fills in the recipient, subject and body', () => {
    const url = buildMailtoUrl('sam@example.com', 'Bali Trip: your summary', 'Hi Sam,\n\nYou owe Alex $55.00');

    expect(url).toBe(
      'mailto:sam@example.com?subject=Bali%20Trip%3A%20your%20summary' +
        '&body=Hi%20Sam%2C%0D%0A%0D%0AYou%20owe%20Alex%20%2455.00'
    );
  });

  it('keeps the subject on one line and gives the body CRLF line breaks', () => {
    const url = buildMailtoUrl(undefined, 'Trip\r\nBcc: evil@example.com\rX\nY', 'a\rb\nc\r\nd');

    expect(url).toBe(
      'mailto:?subject=Trip%20Bcc%3A%20evil%40example.com%20X%20Y&body=a%0D%0Ab%0D%0Ac%0D%0Ad'
    );
  });

  it('does not throw on half of a surrogate pair, and leaves real emoji alone', () => {
    const url = buildMailtoUrl('a\ud800@b.co', 'Trip \ud83d', 'Hi \udc00 😀');

    expect(url).toBe(
      'mailto:a%EF%BF%BD@b.co?subject=Trip%20%EF%BF%BD&body=Hi%20%EF%BF%BD%20%F0%9F%98%80'
    );
  });

  it('opens a draft with an empty "To" when there is no address', () => {
    expect(buildMailtoUrl(undefined, 'S', 'B')).toBe('mailto:?subject=S&body=B');
  });

  it('keeps names and addresses from adding or cutting off parts of the link', () => {
    const url = buildMailtoUrl('sam+trip@example.com', 'Rock & Roll? 100%', 'A&cc=evil@example.com #1 ₱5');
    const parsed = new URL(url);

    expect(url.startsWith('mailto:sam%2Btrip@example.com?')).toBe(true);
    expect([...parsed.searchParams.keys()]).toEqual(['subject', 'body']);
    expect(decodeURIComponent(url.split('subject=')[1].split('&body=')[0])).toBe('Rock & Roll? 100%');
    expect(decodeURIComponent(url.split('&body=')[1])).toBe('A&cc=evil@example.com #1 ₱5');
    expect(parsed.hash).toBe('');
  });
});
