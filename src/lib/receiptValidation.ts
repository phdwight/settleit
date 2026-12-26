import type { ReceiptBreakdown } from './types';
import { isMonetaryZero, MONEY_EPSILON, roundCents } from './money';

export interface ItemizedValidationResult {
  itemsSubtotal: number;
  tax: number;
  computedTotal: number;
  targetTotal: number;
  difference: number;
  unassignedItemIds: string[];
  includedParticipantIds: string[];
  hasNegativeShare: boolean;
  hasNegativeTax: boolean;
  isBalanced: boolean;
  isValid: boolean;
}

export interface PercentageValidationResult {
  totalPercent: number;
  remainingPercent: number;
  hasNegative: boolean;
  isValid: boolean;
}

export function validateItemizedBreakdown(
  totalAmount: number,
  breakdown: ReceiptBreakdown,
  participantIds: string[]
): ItemizedValidationResult {
  const participantSet = new Set(participantIds);
  const itemsSubtotal = roundCents(breakdown.items.reduce((s, item) => s + item.amount, 0));
  const tax = Number.isFinite(breakdown.tax) ? roundCents(breakdown.tax) : 0;
  const hasNegativeTax = tax < -MONEY_EPSILON;
  const computedTotal = roundCents(itemsSubtotal + tax);
  const targetTotal = roundCents(totalAmount);
  const difference = roundCents(targetTotal - computedTotal);

  const unassignedItemIds: string[] = [];
  const includedSet = new Set<string>();
  const rawSubtotals: Record<string, number> = {};
  for (const id of participantIds) rawSubtotals[id] = 0;

  for (const item of breakdown.items) {
    const validAssignees = Array.from(new Set(item.assignedTo.filter(id => participantSet.has(id))));
    if (validAssignees.length === 0) {
      if (!isMonetaryZero(item.amount)) unassignedItemIds.push(item.id);
      continue;
    }
    const share = item.amount / validAssignees.length;
    for (const id of validAssignees) {
      includedSet.add(id);
      rawSubtotals[id] += share;
    }
  }

  const includedParticipantIds = participantIds.filter(id => includedSet.has(id));
  const hasNegativeShare = includedParticipantIds.some(id => rawSubtotals[id] < -MONEY_EPSILON);
  const isBalanced = isMonetaryZero(difference);

  const isValid =
    targetTotal > 0 &&
    breakdown.items.length > 0 &&
    isBalanced &&
    unassignedItemIds.length === 0 &&
    !hasNegativeShare &&
    !hasNegativeTax &&
    includedParticipantIds.length > 0;

  return {
    itemsSubtotal,
    tax,
    computedTotal,
    targetTotal,
    difference,
    unassignedItemIds,
    includedParticipantIds,
    hasNegativeShare,
    hasNegativeTax,
    isBalanced,
    isValid,
  };
}

export function validatePercentages(
  percentages: Record<string, number>,
  participantIds: string[]
): PercentageValidationResult {
  const totalPercent = roundCents(
    participantIds.reduce((s, id) => s + (percentages[id] ?? 0), 0)
  );
  const remainingPercent = roundCents(100 - totalPercent);
  const hasNegative = participantIds.some(id => (percentages[id] ?? 0) < 0);
  const isValid =
    participantIds.length > 0 &&
    !hasNegative &&
    Math.abs(remainingPercent) <= 0.01;

  return {
    totalPercent,
    remainingPercent,
    hasNegative,
    isValid,
  };
}
