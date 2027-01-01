import { EqualSplitStrategy } from '@/lib/strategies/EqualSplitStrategy';

describe('EqualSplitStrategy', () => {
  const strategy = new EqualSplitStrategy();

  it('has type "equal"', () => {
    expect(strategy.type).toBe('equal');
  });

  it('splits evenly among participants', () => {
    const result = strategy.calculate(100, ['a', 'b']);
    expect(result).toEqual([
      { userId: 'a', amount: 50 },
      { userId: 'b', amount: 50 },
    ]);
  });

  it('handles three-way split with rounding', () => {
    const result = strategy.calculate(100, ['a', 'b', 'c']);
    expect(result.map(s => s.amount)).toEqual([33.34, 33.33, 33.33]);
  });

  it('spreads leftover cents one each so shares never differ by more than a cent', () => {
    expect(strategy.calculate(10, ['a', 'b', 'c', 'd', 'e', 'f']).map(s => s.amount)).toEqual([
      1.67, 1.67, 1.67, 1.67, 1.66, 1.66,
    ]);
    // The old "remainder to the first person" rule produced a negative share here.
    expect(
      strategy.calculate(0.05, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']).map(s => s.amount)
    ).toEqual([0.01, 0.01, 0.01, 0.01, 0.01, 0, 0, 0]);
  });

  it('returns empty array for no participants', () => {
    expect(strategy.calculate(100, [])).toEqual([]);
  });

  it('assigns full amount to single participant', () => {
    const result = strategy.calculate(50, ['a']);
    expect(result).toEqual([{ userId: 'a', amount: 50 }]);
  });

  it('handles zero amount', () => {
    const result = strategy.calculate(0, ['a', 'b']);
    expect(result).toEqual([
      { userId: 'a', amount: 0 },
      { userId: 'b', amount: 0 },
    ]);
  });
});
