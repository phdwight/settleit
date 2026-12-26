import { SplitCalculator } from '@/lib/SplitCalculator';

describe('SplitCalculator', () => {
  const calc = new SplitCalculator();

  it('calculates equal split', () => {
    const result = calc.calculate(100, ['a', 'b'], 'equal');
    expect(result).toEqual([
      { userId: 'a', amount: 50 },
      { userId: 'b', amount: 50 },
    ]);
  });

  it('calculates manual split', () => {
    const result = calc.calculate(100, ['a', 'b'], 'manual', { a: 70, b: 30 });
    expect(result).toEqual([
      { userId: 'a', amount: 70 },
      { userId: 'b', amount: 30 },
    ]);
  });

  it('calculates percentage split', () => {
    const result = calc.calculate(100, ['a', 'b', 'c'], 'percentage', undefined, {
      percentages: { a: 50, b: 25, c: 25 },
    });
    expect(result).toEqual([
      { userId: 'a', amount: 50 },
      { userId: 'b', amount: 25 },
      { userId: 'c', amount: 25 },
    ]);
  });

  it('calculates itemized split', () => {
    const result = calc.calculate(44, ['a', 'b'], 'itemized', undefined, {
      receiptBreakdown: {
        items: [
          { id: '1', name: 'Steak', amount: 30, assignedTo: ['a'] },
          { id: '2', name: 'Salad', amount: 10, assignedTo: ['b'] },
        ],
        tax: 4,
        taxSplitMode: 'proportional',
        receiptTotal: 44,
      },
    });
    expect(result).toEqual([
      { userId: 'a', amount: 33 },
      { userId: 'b', amount: 11 },
    ]);
  });

  it('throws for unknown strategy', () => {
    expect(() => calc.calculate(100, ['a'], 'unknown')).toThrow('Unknown split strategy: unknown');
  });

  it('supports registering a custom strategy', () => {
    const custom = {
      type: 'custom' as unknown as 'equal',
      calculate: (_total: number, ids: string[]) =>
        ids.map(id => ({ userId: id, amount: 0 })),
    };
    calc.registerStrategy(custom);
    const result = calc.calculate(100, ['a', 'b'], 'custom');
    expect(result).toEqual([
      { userId: 'a', amount: 0 },
      { userId: 'b', amount: 0 },
    ]);
  });
});
