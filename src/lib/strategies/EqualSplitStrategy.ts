import type { SplitDetail, SplitStrategy } from '../types';
import { distributeByWeights } from '../money';

export class EqualSplitStrategy implements SplitStrategy {
  readonly type = 'equal' as const;

  calculate(totalAmount: number, participantIds: string[]): SplitDetail[] {
    // Largest-remainder allocation: leftover cents go to the earliest
    // participants one cent each, so shares never differ by more than a cent.
    const distributed = distributeByWeights(
      totalAmount,
      participantIds.map(id => ({ key: id, weight: 1 }))
    );
    return participantIds.map(id => ({ userId: id, amount: distributed[id] ?? 0 }));
  }
}
