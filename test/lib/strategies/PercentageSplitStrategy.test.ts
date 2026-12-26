import { PercentageSplitStrategy } from '@/lib/strategies/PercentageSplitStrategy';
import { roundCents } from '@/lib/money';

describe('PercentageSplitStrategy', () => {
  const strategy = new PercentageSplitStrategy();

  it('has type "percentage"', () => {
    expect(strategy.type).toBe('percentage');
  });

  it('splits according to exact percentages', () => {
    const result = strategy.calculate(100, ['a', 'b'], undefined, {
      percentages: { a: 70, b: 30 },
    });
    expect(result).toEqual([
      { userId: 'a', amount: 70 },
      { userId: 'b', amount: 30 },
    ]);
  });

  it('preserves exact cent total when rounding uneven percentages', () => {
    const result = strategy.calculate(100, ['a', 'b', 'c'], undefined, {
      percentages: { a: 33.33, b: 33.33, c: 33.34 },
    });
    const sum = roundCents(result.reduce((s, r) => s + r.amount, 0));
    expect(sum).toBe(100);
    expect(result).toEqual([
      { userId: 'a', amount: 33.33 },
      { userId: 'b', amount: 33.33 },
      { userId: 'c', amount: 33.34 },
    ]);
  });

  it('handles equal percentages on indivisible total via largest remainder', () => {
    const result = strategy.calculate(10, ['a', 'b', 'c'], undefined, {
      percentages: { a: 33.33, b: 33.33, c: 33.33 },
    });
    expect(roundCents(result.reduce((s, r) => s + r.amount, 0))).toBe(10);
    expect(result[0].amount).toBe(3.34);
    expect(result[1].amount).toBe(3.33);
    expect(result[2].amount).toBe(3.33);
  });

  it('returns empty array for no participants or missing options', () => {
    expect(strategy.calculate(100, [], undefined, { percentages: {} })).toEqual([]);
    expect(strategy.calculate(100, ['a', 'b'])).toEqual([]);
  });

  it('treats missing or negative participant percentages as 0', () => {
    const result = strategy.calculate(60, ['a', 'b', 'c'], undefined, {
      percentages: { a: 100, c: -10 },
    });
    expect(result).toEqual([
      { userId: 'a', amount: 60 },
      { userId: 'b', amount: 0 },
      { userId: 'c', amount: 0 },
    ]);
  });
});
