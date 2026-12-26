import type { SplitStrategy, SplitDetail, SplitOptions } from './types';
import { EqualSplitStrategy } from './strategies/EqualSplitStrategy';
import { ManualSplitStrategy } from './strategies/ManualSplitStrategy';
import { PercentageSplitStrategy } from './strategies/PercentageSplitStrategy';
import { ItemizedSplitStrategy } from './strategies/ItemizedSplitStrategy';

export class SplitCalculator {
  private strategies: Map<string, SplitStrategy>;

  constructor() {
    const equal = new EqualSplitStrategy();
    const manual = new ManualSplitStrategy();
    const percentage = new PercentageSplitStrategy();
    const itemized = new ItemizedSplitStrategy();
    this.strategies = new Map<string, SplitStrategy>([
      [equal.type, equal],
      [manual.type, manual],
      [percentage.type, percentage],
      [itemized.type, itemized],
    ]);
  }

  registerStrategy(strategy: SplitStrategy): void {
    this.strategies.set(strategy.type, strategy);
  }

  calculate(
    totalAmount: number,
    participantIds: string[],
    strategyType: string,
    manualAmounts?: Record<string, number>,
    options?: SplitOptions
  ): SplitDetail[] {
    const strategy = this.strategies.get(strategyType);
    if (!strategy) throw new Error(`Unknown split strategy: ${strategyType}`);
    return strategy.calculate(totalAmount, participantIds, manualAmounts, options);
  }
}
