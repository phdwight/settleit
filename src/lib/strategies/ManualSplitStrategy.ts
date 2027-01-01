import type { SplitDetail, SplitStrategy } from '../types';
import { roundCents } from '../money';

export class ManualSplitStrategy implements SplitStrategy {
  readonly type = 'manual' as const;

  calculate(totalAmount: number, participantIds: string[], manualAmounts?: Record<string, number>): SplitDetail[] {
    if (!manualAmounts) return [];
    return participantIds.map(id => ({
      userId: id,
      amount: roundCents(manualAmounts[id] ?? 0),
    }));
  }
}
