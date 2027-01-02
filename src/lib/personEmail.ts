import { formatAmount } from './currency';
import { messages } from './messages';
import { isMonetaryZero } from './money';
import { buildPersonBreakdowns } from './personBreakdown';
import type { CurrencySummaryGroup, User } from './types';

// One bare address. Left out on purpose: display names, lists and comments
// (`Bob <b@x.co>`, `a@x.co,b@y.co`), URL syntax (`a@x.co?cc=…`), and every
// control, invisible-format or broken character (Unicode category C) that a
// paste or an imported file can carry.
const ADDRESS_CHAR = '[^\\s@<>(),;:"\\\\?&=#/%\\p{C}]';
const EMAIL_PATTERN = new RegExp(
  `^(?!.*\\.\\.)(?!.*@\\.)(?!.*\\.$)${ADDRESS_CHAR}+@${ADDRESS_CHAR}+\\.${ADDRESS_CHAR}+$`,
  'u'
);
const MAX_EMAIL_LENGTH = 254;

/** A trimmed address that looks like an email, or undefined. */
export function normalizeEmail(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(trimmed) ? trimmed : undefined;
}

/**
 * Plain-text summary for one person: their share, what they paid and what
 * they still owe or are owed, one block per currency they are part of.
 */
export function buildPersonSummaryText(
  eventName: string,
  person: User,
  groups: CurrencySummaryGroup[],
  participants: User[]
): string {
  const getName = (id: string) =>
    participants.find(p => p.id === id)?.name ?? messages.app.unknownParticipant;
  const isMulti = groups.length > 1;

  const blocks: string[] = [];
  for (const group of groups) {
    const money = (amount: number) => formatAmount(amount, group.currency);
    const totals = buildPersonBreakdowns(participants, group.expenses, group.payments).find(
      b => b.userId === person.id
    );
    const debts = group.debts.filter(d => d.from === person.id || d.to === person.id);
    const amounts = totals
      ? [totals.totalShare, totals.totalPaid, totals.settlementsPaid, totals.settlementsReceived]
      : [];
    if (debts.length === 0 && amounts.every(isMonetaryZero)) continue;

    const lines: string[] = [];
    if (isMulti) lines.push(group.currency ?? messages.currency.unspecifiedName);
    if (totals) {
      lines.push(messages.email.share(money(totals.totalShare)));
      if (!isMonetaryZero(totals.totalPaid)) {
        lines.push(messages.email.paid(money(totals.totalPaid)));
      }
      if (!isMonetaryZero(totals.settlementsPaid)) {
        lines.push(messages.email.paymentsSent(money(totals.settlementsPaid)));
      }
      if (!isMonetaryZero(totals.settlementsReceived)) {
        lines.push(messages.email.paymentsReceived(money(totals.settlementsReceived)));
      }
    }
    if (debts.length === 0) {
      lines.push(messages.email.settled);
    } else {
      for (const debt of debts) {
        const amount = formatAmount(debt.amount, debt.currency ?? group.currency);
        lines.push(
          debt.from === person.id
            ? messages.email.youOwe(getName(debt.to), amount)
            : messages.email.owesYou(getName(debt.from), amount)
        );
      }
    }
    blocks.push(lines.join('\n'));
  }

  return [
    messages.email.greeting(person.name),
    messages.email.opening(eventName),
    ...(blocks.length > 0 ? blocks : [messages.email.nothingToSettle]),
  ].join('\n\n');
}

/**
 * A `mailto:` link that opens the device's mail app with the message filled
 * in. Without an address the draft opens with an empty "To" field.
 */
export function buildMailtoUrl(to: string | undefined, subject: string, body: string): string {
  // encodeURIComponent throws on half of a surrogate pair, which an imported
  // file can put in a name. With the `u` flag this matches only unpaired ones.
  const encode = (text: string) => encodeURIComponent(text.replace(/[\ud800-\udfff]/gu, '\ufffd'));
  // Keep "@" readable; everything else that could end the address is escaped.
  const address = to ? encode(to).replace(/%40/g, '@') : '';
  // A subject is one line: a line break in an imported event name must not
  // start a new header. Mail apps expect CRLF line breaks in the body (RFC 6068).
  const subjectLine = encode(subject.replace(/[\r\n]+/g, ' '));
  const bodyText = encode(body.replace(/\r\n|\r|\n/g, '\r\n'));
  return `mailto:${address}?subject=${subjectLine}&body=${bodyText}`;
}
