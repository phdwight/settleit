/**
 * Money helpers — single source of truth for monetary rounding.
 *
 * All monetary values in the app are stored as JS numbers but treated as
 * having cent-precision. Use these helpers instead of inlining
 * `Math.round(x * 100) / 100` or magic 0.005 thresholds.
 */

/** Smallest meaningful monetary delta. Values below this are treated as zero. */
export const MONEY_EPSILON = 0.005;

/** Round a number to 2 decimal places (cent precision). */
export function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/** True when |amount| is below the monetary epsilon (i.e. effectively zero). */
export function isMonetaryZero(amount: number): boolean {
  return Math.abs(amount) < MONEY_EPSILON;
}

/**
 * Distribute a monetary total across weighted keys using largest-remainder
 * (Hamilton) cent allocation so the rounded result always sums to totalAmount.
 */
export function distributeByWeights(
  totalAmount: number,
  entries: { key: string; weight: number }[]
): Record<string, number> {
  const result: Record<string, number> = {};
  if (entries.length === 0) return result;

  if (!Number.isFinite(totalAmount)) {
    for (const entry of entries) result[entry.key] = 0;
    return result;
  }

  const totalCents = Math.round(totalAmount * 100);
  if (totalCents === 0) {
    for (const entry of entries) result[entry.key] = 0;
    return result;
  }

  const positiveWeights = entries.map(entry =>
    Number.isFinite(entry.weight) ? Math.max(0, entry.weight) : 0
  );
  const totalWeight = positiveWeights.reduce((sum, w) => sum + w, 0);
  if (totalWeight <= 0) {
    for (const entry of entries) result[entry.key] = 0;
    return result;
  }

  const absTotalCents = Math.abs(totalCents);
  const sign = totalCents < 0 ? -1 : 1;

  const quotas = positiveWeights.map((weight, index) => {
    const exact = (absTotalCents * weight) / totalWeight;
    const floor = Math.floor(exact);
    return { index, floor, remainder: exact - floor };
  });

  const floorSum = quotas.reduce((sum, q) => sum + q.floor, 0);
  const leftover = absTotalCents - floorSum;

  const centsByIndex = quotas.map(q => q.floor);
  const ranked = [...quotas].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.index - b.index;
  });

  for (let i = 0; i < leftover; i++) {
    centsByIndex[ranked[i].index] += 1;
  }

  entries.forEach((entry, index) => {
    const cents = centsByIndex[index];
    result[entry.key] = cents === 0 ? 0 : roundCents((sign * cents) / 100);
  });

  return result;
}
