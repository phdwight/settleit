import { roundCents, isMonetaryZero, MONEY_EPSILON, distributeByWeights } from '@/lib/money';

describe('money', () => {
  describe('roundCents', () => {
    it('rounds to 2 decimal places', () => {
      // Note: 1.005 lands on 1.00 due to IEEE-754 (1.005 * 100 ≈ 100.4999…).
      // The helper preserves the existing app-wide rounding behavior.
      expect(roundCents(1.004)).toBe(1.0);
      expect(roundCents(1.236)).toBe(1.24);
      expect(roundCents(1.234)).toBe(1.23);
      expect(roundCents(2.005)).toBe(2.01);
    });

    it('passes through whole numbers', () => {
      expect(roundCents(10)).toBe(10);
      expect(roundCents(0)).toBe(0);
    });

    it('handles negatives', () => {
      expect(roundCents(-1.236)).toBeCloseTo(-1.24, 2);
    });
  });

  describe('isMonetaryZero', () => {
    it('treats values below epsilon as zero', () => {
      expect(isMonetaryZero(0)).toBe(true);
      expect(isMonetaryZero(MONEY_EPSILON / 2)).toBe(true);
      expect(isMonetaryZero(-MONEY_EPSILON / 2)).toBe(true);
    });

    it('treats values at or above epsilon as non-zero', () => {
      expect(isMonetaryZero(MONEY_EPSILON)).toBe(false);
      expect(isMonetaryZero(0.01)).toBe(false);
      expect(isMonetaryZero(-0.01)).toBe(false);
    });
  });

  describe('MONEY_EPSILON', () => {
    it('is half a cent', () => {
      expect(MONEY_EPSILON).toBe(0.005);
    });
  });

  describe('distributeByWeights', () => {
    it('returns an empty object for empty entries', () => {
      expect(distributeByWeights(100, [])).toEqual({});
    });

    it('splits evenly when weights are equal and divisible', () => {
      expect(
        distributeByWeights(100, [
          { key: 'a', weight: 1 },
          { key: 'b', weight: 1 },
        ])
      ).toEqual({ a: 50, b: 50 });
    });

    it('distributes remainder cents by largest remainder with stable tie-breaking', () => {
      const result = distributeByWeights(100, [
        { key: 'a', weight: 1 },
        { key: 'b', weight: 1 },
        { key: 'c', weight: 1 },
      ]);
      expect(result).toEqual({ a: 33.34, b: 33.33, c: 33.33 });
    });

    it('handles 33.33 / 33.33 / 33.34 percentages summing exactly to total', () => {
      const result = distributeByWeights(100, [
        { key: 'a', weight: 33.33 },
        { key: 'b', weight: 33.33 },
        { key: 'c', weight: 33.34 },
      ]);
      expect(result).toEqual({ a: 33.33, b: 33.33, c: 33.34 });
      expect(roundCents(Object.values(result).reduce((s, v) => s + v, 0))).toBe(100);
    });

    it('handles $0.01 split among 3 people', () => {
      const result = distributeByWeights(0.01, [
        { key: 'a', weight: 1 },
        { key: 'b', weight: 1 },
        { key: 'c', weight: 1 },
      ]);
      expect(result).toEqual({ a: 0.01, b: 0, c: 0 });
    });

    it('returns zeros when total is zero', () => {
      expect(
        distributeByWeights(0, [
          { key: 'a', weight: 2 },
          { key: 'b', weight: 3 },
        ])
      ).toEqual({ a: 0, b: 0 });
    });

    it('returns zeros when all weights are zero or negative', () => {
      expect(
        distributeByWeights(50, [
          { key: 'a', weight: 0 },
          { key: 'b', weight: -5 },
        ])
      ).toEqual({ a: 0, b: 0 });
    });

    it('handles negative totals without negative zero', () => {
      const result = distributeByWeights(-10, [
        { key: 'a', weight: 1 },
        { key: 'b', weight: 1 },
        { key: 'c', weight: 1 },
      ]);
      expect(result).toEqual({ a: -3.34, b: -3.33, c: -3.33 });
      expect(roundCents(Object.values(result).reduce((s, v) => s + v, 0))).toBe(-10);

      const withZero = distributeByWeights(-0.01, [
        { key: 'a', weight: 1 },
        { key: 'b', weight: 1 },
      ]);
      expect(Object.is(withZero.b, 0)).toBe(true);
    });

    it('preserves exact cent sum across arbitrary weights', () => {
      const entries = [
        { key: 'a', weight: 12.5 },
        { key: 'b', weight: 27.3 },
        { key: 'c', weight: 60.2 },
      ];
      for (const total of [19.99, 37.41, 83.27, 123.45, 999.99]) {
        const result = distributeByWeights(total, entries);
        const sum = roundCents(Object.values(result).reduce((s, v) => s + v, 0));
        expect(sum).toBe(roundCents(total));
      }
    });

    it('returns zeros for non-finite totals and ignores non-finite weights', () => {
      expect(
        distributeByWeights(Number.NaN, [
          { key: 'a', weight: 1 },
          { key: 'b', weight: 2 },
        ])
      ).toEqual({ a: 0, b: 0 });
      expect(
        distributeByWeights(Number.POSITIVE_INFINITY, [{ key: 'a', weight: 1 }])
      ).toEqual({ a: 0 });
      expect(
        distributeByWeights(100, [
          { key: 'a', weight: Number.NaN },
          { key: 'b', weight: Number.POSITIVE_INFINITY },
          { key: 'c', weight: 2 },
        ])
      ).toEqual({ a: 0, b: 0, c: 100 });
    });
  });
});
