import { formatAmount } from './currency';
import { messages } from './messages';
import type { CurrencySummaryGroup, User } from './types';

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Plain-text "who owes whom", one block per currency, for a group chat. */
export function buildSummaryText(
  eventName: string,
  groups: CurrencySummaryGroup[],
  participants: User[]
): string {
  const getName = (id: string) =>
    participants.find(p => p.id === id)?.name ?? messages.app.unknownParticipant;
  const isMulti = groups.length > 1;

  const blocks = groups.map(group => {
    const lines: string[] = [];
    if (isMulti) lines.push(group.currency ?? messages.currency.unspecifiedName);
    if (group.debts.length > 0) {
      for (const debt of group.debts) {
        lines.push(
          messages.share.debtLine(
            getName(debt.from),
            getName(debt.to),
            formatAmount(debt.amount, debt.currency ?? group.currency)
          )
        );
      }
    } else if (group.expenses.length > 0) {
      lines.push(messages.summary.allSettled);
    } else {
      // Only payments that cancel out: say what the screen says.
      lines.push(
        isMulti
          ? messages.currency.noExpensesInCurrency(
              group.currency ?? messages.currency.unspecifiedName
            )
          : messages.summary.noExpenses
      );
    }
    if (group.expenses.length > 0) {
      lines.push(messages.share.totalSpent(formatAmount(group.totalSpent, group.currency)));
    }
    return lines.join('\n');
  });

  return [messages.share.title(eventName), ...blocks].join('\n\n');
}

/**
 * Opens the device's share sheet; where there is none (most desktop
 * browsers) or it fails, copies the text to the clipboard instead.
 */
export async function shareText(title: string, text: string): Promise<ShareOutcome> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      // Closing the share sheet is a choice, not a failure, and a second tap
      // while it is open (InvalidStateError) changes nothing: don't copy behind it.
      const name = (err as { name?: string } | null)?.name;
      if (name === 'AbortError' || name === 'InvalidStateError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
