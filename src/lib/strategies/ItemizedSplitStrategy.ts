import type { SplitDetail, SplitOptions, SplitStrategy } from '../types';
import { distributeByWeights, MONEY_EPSILON } from '../money';

export class ItemizedSplitStrategy implements SplitStrategy {
  readonly type = 'itemized' as const;

  calculate(
    totalAmount: number,
    participantIds: string[],
    _manualAmounts?: Record<string, number>,
    options?: SplitOptions
  ): SplitDetail[] {
    const breakdown = options?.receiptBreakdown;
    if (participantIds.length === 0 || !breakdown) return [];

    const participantSet = new Set(participantIds);
    const itemSubtotals: Record<string, number> = {};
    for (const id of participantIds) itemSubtotals[id] = 0;

    const includedSet = new Set<string>();

    for (const item of breakdown.items) {
      const assignees = Array.from(new Set(item.assignedTo.filter(id => participantSet.has(id))));
      if (assignees.length === 0) continue;
      const share = item.amount / assignees.length;
      for (const id of assignees) {
        itemSubtotals[id] += share;
        includedSet.add(id);
      }
    }

    const tax = Number.isFinite(breakdown.tax) ? Math.max(0, breakdown.tax) : 0;
    const taxShares: Record<string, number> = {};
    for (const id of participantIds) taxShares[id] = 0;

    const taxTargets =
      includedSet.size > 0
        ? participantIds.filter(id => includedSet.has(id))
        : participantIds;

    if (breakdown.taxSplitMode === 'equal') {
      const perTarget = taxTargets.length > 0 ? tax / taxTargets.length : 0;
      for (const id of taxTargets) taxShares[id] = perTarget;
    } else {
      const positiveSubtotalsSum = participantIds.reduce(
        (sum, id) => sum + Math.max(0, itemSubtotals[id]),
        0
      );
      if (positiveSubtotalsSum > MONEY_EPSILON) {
        for (const id of participantIds) {
          taxShares[id] = tax * (Math.max(0, itemSubtotals[id]) / positiveSubtotalsSum);
        }
      } else {
        const perTarget = taxTargets.length > 0 ? tax / taxTargets.length : 0;
        for (const id of taxTargets) taxShares[id] = perTarget;
      }
    }

    const entries = participantIds.map(id => ({
      key: id,
      weight: Math.max(0, itemSubtotals[id] + taxShares[id]),
    }));

    const distributed = distributeByWeights(totalAmount, entries);
    return participantIds.map(id => ({
      userId: id,
      amount: distributed[id] ?? 0,
    }));
  }
}
