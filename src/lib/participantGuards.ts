import type { Expense } from './types';
import { isMonetaryZero } from './money';

export type ParticipantBlockReason = 'payer' | 'exclusiveItem' | 'solePercentage' | null;

/**
 * True when the given participant appears as a payer on any expense.
 * Removing such a participant would invalidate the expense's `paidBy` total,
 * so the UI and reducer both block it.
 */
export function hasPaidAnyExpense(participantId: string, expenses: Expense[]): boolean {
  return expenses.some(ex => {
    if (Array.isArray(ex.paidBy)) {
      return ex.paidBy.some(py => py.userId === participantId);
    }
    return ex.paidBy === participantId;
  });
}

/**
 * Returns why a participant cannot be removed without breaking expense invariants,
 * or `null` when removal is safe.
 */
export function getParticipantBlockReason(
  participantId: string,
  expenses: Expense[],
  activeParticipantIds?: Iterable<string>
): ParticipantBlockReason {
  if (hasPaidAnyExpense(participantId, expenses)) {
    return 'payer';
  }

  const activeSet = activeParticipantIds ? new Set(activeParticipantIds) : null;

  for (const ex of expenses) {
    if (ex.splitType === 'itemized' && ex.receiptBreakdown) {
      const remainingAssigned = new Set<string>();
      let participantHadAnyItem = false;

      for (const item of ex.receiptBreakdown.items) {
        const uniqueAssignees = Array.from(new Set(item.assignedTo)).filter(
          id => !activeSet || activeSet.has(id)
        );
        if (uniqueAssignees.includes(participantId)) {
          participantHadAnyItem = true;
          const others = uniqueAssignees.filter(id => id !== participantId);
          if (!isMonetaryZero(item.amount) && others.length === 0) {
            return 'exclusiveItem';
          }
          for (const id of others) remainingAssigned.add(id);
        } else {
          for (const id of uniqueAssignees) remainingAssigned.add(id);
        }
      }

      if (participantHadAnyItem && remainingAssigned.size === 0) {
        return 'exclusiveItem';
      }
    }

    if (ex.splitType === 'percentage' && ex.splits.some(s => s.userId === participantId)) {
      const remainingSplits = ex.splits.filter(s => s.userId !== participantId);
      if (remainingSplits.length === 0) {
        return 'solePercentage';
      }
      if (ex.splitPercentages) {
        const remainingWeight = remainingSplits.reduce(
          (sum, s) => sum + Math.max(0, ex.splitPercentages![s.userId] ?? 0),
          0
        );
        if (remainingWeight <= 0) {
          return 'solePercentage';
        }
      } else {
        const remainingAmount = remainingSplits.reduce(
          (sum, s) => sum + Math.max(0, s.amount),
          0
        );
        if (remainingAmount <= 0) {
          return 'solePercentage';
        }
      }
    }
  }

  return null;
}

export function isParticipantRemovalBlocked(
  participantId: string,
  expenses: Expense[],
  activeParticipantIds?: Iterable<string>
): boolean {
  return getParticipantBlockReason(participantId, expenses, activeParticipantIds) !== null;
}
