import type { SplitDetail, SplitOptions, SplitStrategy } from '../types';
import { distributeByWeights } from '../money';

export class PercentageSplitStrategy implements SplitStrategy {
  readonly type = 'percentage' as const;

  calculate(
    totalAmount: number,
    participantIds: string[],
    _manualAmounts?: Record<string, number>,
    options?: SplitOptions
  ): SplitDetail[] {
    if (participantIds.length === 0 || !options?.percentages) return [];

    const entries = participantIds.map(id => ({
      key: id,
      weight: Math.max(0, options.percentages![id] ?? 0),
    }));

    const distributed = distributeByWeights(totalAmount, entries);
    return participantIds.map(id => ({
      userId: id,
      amount: distributed[id] ?? 0,
    }));
  }
}
