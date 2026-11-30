// Score ranges: ≤20, >20–40, >40–60, >60–80, >80.
// The range is chosen from the exact score, never the rounded one.

import type { Fraction } from "./formulas.ts";
import type { ScoreRange } from "./types.ts";

/** Upper limits of ranges 1 to 4. A score equal to a limit stays in the lower range. */
export const RANGE_UPPER_LIMITS = [20, 40, 60, 80] as const;

/** Works on the exact fraction, so a score of exactly 20 is always range 1. */
export function rangeForFraction({ numerator, denominator }: Fraction): ScoreRange {
  if (denominator <= 0) throw new RangeError("Score denominator must be positive.");
  if (numerator < 0 || numerator > 100 * denominator) {
    throw new RangeError("Score must be between 0 and 100.");
  }
  // Count how many limits the score is above: numerator ÷ denominator > limit.
  const above = RANGE_UPPER_LIMITS.filter((limit) => numerator > limit * denominator).length;
  return (above + 1) as ScoreRange;
}

/** For a score already held as a whole number (for example a stored, rounded value). */
export function rangeForScore(score: number): ScoreRange {
  if (!Number.isInteger(score)) {
    throw new RangeError("rangeForScore needs a whole number; use rangeForFraction for exact scores.");
  }
  return rangeForFraction({ numerator: score, denominator: 1 });
}

/**
 * Rounds the exact fraction to the nearest tenth (halves round up), for display.
 * Worked in whole numbers to avoid decimal error: 6.25 shows as 6.3, 12.5 stays 12.5.
 */
export function displayToTenth({ numerator, denominator }: Fraction): number {
  const tenths = Math.floor((20 * numerator + denominator) / (2 * denominator));
  return tenths / 10;
}
