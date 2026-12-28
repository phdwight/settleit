import { isMonetaryZero, MONEY_EPSILON, roundCents } from './money';
import type { Expense, Payment, SplitType, TaxSplitMode, User } from './types';

export type PersonLineKind = 'item' | 'tax' | 'expense' | 'adjustment';

export interface PersonBreakdownLine {
  id: string;
  kind: PersonLineKind;
  label: string;
  amount: number;
  fullAmount?: number;
  sharedCount?: number;
  taxSplitMode?: TaxSplitMode;
  splitType?: SplitType;
  percentage?: number;
}

export interface PersonExpenseGroup {
  expenseId: string;
  expenseDescription: string;
  expenseAmount: number;
  splitType: SplitType;
  totalShare: number;
  lines: PersonBreakdownLine[];
}

export interface PersonBreakdown {
  userId: string;
  name: string | null;
  expenses: PersonExpenseGroup[];
  itemCount: number;
  totalShare: number;
  totalPaid: number;
  settlementsPaid: number;
  settlementsReceived: number;
  netBalance: number;
}

interface AssignedItemShare {
  id: string;
  index: number;
  name: string;
  itemAmount: number;
  sharedCount: number;
  exactShare: number;
}

const RESIDUAL_EPSILON = 1e-9;

function normalizeZero(value: number): number {
  return isMonetaryZero(value) ? 0 : roundCents(value);
}

function centsToAmount(cents: number): number {
  return cents === 0 ? 0 : roundCents(cents / 100);
}

/**
 * Reconcile rounded line amounts to targetAmount without altering exact
 * integer-cent lines (such as solo receipt items). Any residual that cannot
 * be absorbed by fractional lines is returned explicitly as `adjustment`.
 */
function reconcileLineCents(
  exactAmounts: number[],
  targetAmount: number
): { amounts: number[]; adjustment: number } {
  const targetCents = Math.round(targetAmount * 100);
  const roundedCents = exactAmounts.map(exact => Math.round(exact * 100));
  const residuals = exactAmounts.map((exact, index) => exact * 100 - roundedCents[index]);
  const delta = targetCents - roundedCents.reduce((sum, cents) => sum + cents, 0);

  const adjustedCents = [...roundedCents];

  if (delta > 0) {
    const eligible = residuals
      .map((residual, index) => ({ index, residual }))
      .filter(entry => entry.residual > RESIDUAL_EPSILON)
      .sort((a, b) => (b.residual !== a.residual ? b.residual - a.residual : a.index - b.index));
    const count = Math.min(delta, eligible.length);
    for (let i = 0; i < count; i++) {
      adjustedCents[eligible[i].index] += 1;
    }
  } else if (delta < 0) {
    const eligible = residuals
      .map((residual, index) => ({ index, residual }))
      .filter(entry => entry.residual < -RESIDUAL_EPSILON)
      .sort((a, b) => (a.residual !== b.residual ? a.residual - b.residual : a.index - b.index));
    const count = Math.min(-delta, eligible.length);
    for (let i = 0; i < count; i++) {
      adjustedCents[eligible[i].index] -= 1;
    }
  }

  const amounts = adjustedCents.map(centsToAmount);
  const remainingCents = targetCents - adjustedCents.reduce((sum, cents) => sum + cents, 0);
  return {
    amounts,
    adjustment: centsToAmount(remainingCents),
  };
}

function addMapAmount(map: Map<string, number>, userId: string, amount: number): void {
  if (typeof userId !== 'string' || !Number.isFinite(amount)) return;
  map.set(userId, (map.get(userId) ?? 0) + amount);
}

/**
 * Compute per-person itemized expense breakdowns and net balances across an
 * event's expenses and payments. Line amounts inside each itemized expense
 * group reconcile exactly to that person's recorded split amount.
 */
export function buildPersonBreakdowns(
  participants: User[],
  expenses: Expense[],
  payments: Payment[] = []
): PersonBreakdown[] {
  const nameById = new Map<string, string>();
  const orderedUserIds: string[] = [];
  const seenUserIds = new Set<string>();

  for (const participant of participants) {
    if (seenUserIds.has(participant.id)) continue;
    seenUserIds.add(participant.id);
    nameById.set(participant.id, participant.name);
    orderedUserIds.push(participant.id);
  }

  const registerOrphan = (userId: string) => {
    if (seenUserIds.has(userId)) return;
    seenUserIds.add(userId);
    orderedUserIds.push(userId);
  };

  const paidByUser = new Map<string, number>();
  const rawShareByUser = new Map<string, number>();
  const sentByUser = new Map<string, number>();
  const receivedByUser = new Map<string, number>();
  const groupsByUser = new Map<string, PersonExpenseGroup[]>();

  for (const expense of expenses) {
    const safeExpenseAmount =
      typeof expense.amount === 'number' && Number.isFinite(expense.amount)
        ? normalizeZero(expense.amount)
        : 0;

    if (Array.isArray(expense.paidBy)) {
      for (const payer of expense.paidBy) {
        if (!payer || typeof payer.userId !== 'string') continue;
        if (typeof payer.amount !== 'number' || !Number.isFinite(payer.amount)) continue;
        addMapAmount(paidByUser, payer.userId, payer.amount);
        if (!isMonetaryZero(payer.amount)) registerOrphan(payer.userId);
      }
    } else if (typeof (expense.paidBy as unknown) === 'string') {
      // Legacy single-payer format preserved for DebtSimplifier parity.
      const payerId = expense.paidBy as unknown as string;
      addMapAmount(paidByUser, payerId, safeExpenseAmount);
      if (!isMonetaryZero(safeExpenseAmount)) registerOrphan(payerId);
    }

    const splitByUser = new Map<string, number>();
    if (Array.isArray(expense.splits)) {
      for (const split of expense.splits) {
        if (!split || typeof split.userId !== 'string') continue;
        if (typeof split.amount !== 'number' || !Number.isFinite(split.amount)) continue;
        addMapAmount(splitByUser, split.userId, split.amount);
        addMapAmount(rawShareByUser, split.userId, split.amount);
      }
    }

    for (const [userId, rawSplit] of splitByUser.entries()) {
      const normalized = normalizeZero(rawSplit);
      splitByUser.set(userId, normalized);
      if (!isMonetaryZero(normalized)) registerOrphan(userId);
    }

    const splitParticipantIds = Array.from(splitByUser.keys());
    const splitParticipantSet = new Set(splitParticipantIds);

    const pushGroup = (userId: string, group: PersonExpenseGroup) => {
      const existing = groupsByUser.get(userId);
      if (existing) {
        existing.push(group);
      } else {
        groupsByUser.set(userId, [group]);
      }
    };

    const breakdown = expense.receiptBreakdown;
    const isItemizedWithItems =
      expense.splitType === 'itemized' &&
      breakdown &&
      Array.isArray(breakdown.items) &&
      breakdown.items.length > 0;

    if (isItemizedWithItems && breakdown) {
      const itemsForUser = new Map<string, AssignedItemShare[]>();
      const itemSubtotals: Record<string, number> = {};
      for (const id of splitParticipantIds) itemSubtotals[id] = 0;

      const includedSet = new Set<string>();

      breakdown.items.forEach((item, index) => {
        if (!item) return;
        const itemAmount =
          typeof item.amount === 'number' && Number.isFinite(item.amount) ? item.amount : 0;
        const assignees = Array.isArray(item.assignedTo)
          ? Array.from(
              new Set(
                item.assignedTo.filter(
                  (id): id is string => typeof id === 'string' && splitParticipantSet.has(id)
                )
              )
            )
          : [];
        if (assignees.length === 0) return;

        const exactShare = itemAmount / assignees.length;
        const itemName = typeof item.name === 'string' ? item.name.trim() : '';
        const itemId = typeof item.id === 'string' ? item.id : '';

        for (const id of assignees) {
          const share: AssignedItemShare = {
            id: itemId,
            index,
            name: itemName,
            itemAmount,
            sharedCount: assignees.length,
            exactShare,
          };
          const list = itemsForUser.get(id);
          if (list) {
            list.push(share);
          } else {
            itemsForUser.set(id, [share]);
          }
          itemSubtotals[id] += exactShare;
          includedSet.add(id);
        }
      });

      const tax =
        typeof breakdown.tax === 'number' && Number.isFinite(breakdown.tax)
          ? Math.max(0, breakdown.tax)
          : 0;
      const taxSplitMode: TaxSplitMode =
        breakdown.taxSplitMode === 'equal' ? 'equal' : 'proportional';
      const taxShares: Record<string, number> = {};
      for (const id of splitParticipantIds) taxShares[id] = 0;

      const taxTargets =
        includedSet.size > 0
          ? splitParticipantIds.filter(id => includedSet.has(id))
          : splitParticipantIds;

      if (taxSplitMode === 'equal') {
        const perTarget = taxTargets.length > 0 ? tax / taxTargets.length : 0;
        for (const id of taxTargets) taxShares[id] = perTarget;
      } else {
        const positiveSubtotalsSum = splitParticipantIds.reduce(
          (sum, id) => sum + Math.max(0, itemSubtotals[id]),
          0
        );
        if (positiveSubtotalsSum > MONEY_EPSILON) {
          for (const id of splitParticipantIds) {
            taxShares[id] = tax * (Math.max(0, itemSubtotals[id]) / positiveSubtotalsSum);
          }
        } else {
          const perTarget = taxTargets.length > 0 ? tax / taxTargets.length : 0;
          for (const id of taxTargets) taxShares[id] = perTarget;
        }
      }

      for (const userId of splitParticipantIds) {
        const personSplit = splitByUser.get(userId) ?? 0;
        const personItems = itemsForUser.get(userId) ?? [];
        const personExactTax = taxShares[userId] ?? 0;

        if (personItems.length === 0 && isMonetaryZero(personSplit)) continue;

        const hasExactTax = personExactTax > 0;
        const exactAmounts = [
          ...personItems.map(item => item.exactShare),
          ...(hasExactTax ? [personExactTax] : []),
        ];
        const { amounts, adjustment } = reconcileLineCents(exactAmounts, personSplit);

        const lines: PersonBreakdownLine[] = personItems.map((item, idx) => ({
          id: `item-${item.id || item.index}-${item.index}`,
          kind: 'item',
          label: item.name,
          amount: amounts[idx],
          fullAmount: normalizeZero(item.itemAmount),
          sharedCount: item.sharedCount,
        }));

        if (hasExactTax) {
          const taxAmount = amounts[personItems.length];
          if (!isMonetaryZero(taxAmount)) {
            lines.push({
              id: 'tax',
              kind: 'tax',
              label: '',
              amount: taxAmount,
              taxSplitMode,
            });
          }
        }

        if (!isMonetaryZero(adjustment)) {
          lines.push({
            id: 'adjustment',
            kind: 'adjustment',
            label: '',
            amount: adjustment,
          });
        }

        pushGroup(userId, {
          expenseId: expense.id,
          expenseDescription: expense.description,
          expenseAmount: safeExpenseAmount,
          splitType: expense.splitType,
          totalShare: personSplit,
          lines,
        });
      }
    } else {
      for (const userId of splitParticipantIds) {
        const personSplit = splitByUser.get(userId) ?? 0;
        if (isMonetaryZero(personSplit)) continue;

        const rawPct =
          expense.splitType === 'percentage' ? expense.splitPercentages?.[userId] : undefined;

        const line: PersonBreakdownLine = {
          id: `expense-${expense.id}`,
          kind: 'expense',
          label: expense.description,
          amount: personSplit,
          fullAmount: safeExpenseAmount,
          splitType: expense.splitType,
          ...(expense.splitType === 'equal' ? { sharedCount: splitParticipantIds.length } : {}),
          ...(typeof rawPct === 'number' && Number.isFinite(rawPct) ? { percentage: rawPct } : {}),
        };

        pushGroup(userId, {
          expenseId: expense.id,
          expenseDescription: expense.description,
          expenseAmount: safeExpenseAmount,
          splitType: expense.splitType,
          totalShare: personSplit,
          lines: [line],
        });
      }
    }
  }

  for (const payment of payments) {
    if (!payment || typeof payment.amount !== 'number' || !Number.isFinite(payment.amount)) {
      continue;
    }
    if (typeof payment.from === 'string') {
      addMapAmount(sentByUser, payment.from, payment.amount);
      if (!isMonetaryZero(payment.amount)) registerOrphan(payment.from);
    }
    if (typeof payment.to === 'string') {
      addMapAmount(receivedByUser, payment.to, payment.amount);
      if (!isMonetaryZero(payment.amount)) registerOrphan(payment.to);
    }
  }

  return orderedUserIds.map(userId => {
    const userExpenses = groupsByUser.get(userId) ?? [];
    const rawTotalShare = rawShareByUser.get(userId) ?? 0;
    const rawTotalPaid = paidByUser.get(userId) ?? 0;
    const rawSent = sentByUser.get(userId) ?? 0;
    const rawReceived = receivedByUser.get(userId) ?? 0;

    const totalShare = normalizeZero(rawTotalShare);
    const itemCount = userExpenses.reduce(
      (sum, group) =>
        sum + group.lines.filter(line => line.kind === 'item' || line.kind === 'expense').length,
      0
    );
    const totalPaid = normalizeZero(rawTotalPaid);
    const settlementsPaid = normalizeZero(rawSent);
    const settlementsReceived = normalizeZero(rawReceived);
    const netBalance = normalizeZero(rawTotalPaid - rawTotalShare + rawSent - rawReceived);

    return {
      userId,
      name: nameById.get(userId) ?? null,
      expenses: userExpenses,
      itemCount,
      totalShare,
      totalPaid,
      settlementsPaid,
      settlementsReceived,
      netBalance,
    };
  });
}
