// Scoring formulas.
//
// Each formula turns a domain's answers into a score from 0 to 100. Scores are
// kept as a fraction (numerator ÷ denominator) of whole numbers, because
// computers store decimals imprecisely: (2.2 − 1) ÷ 4 × 100 comes out as
// 30.000000000000004 rather than 30. A tiny error like that next to a range
// limit (20, 40, 60, 80) could put a score in the wrong range, and so show the
// wrong narrative. Whole-number fractions rule that out entirely.

export const SCALE_MIN = 1;
export const SCALE_MAX = 5;

export interface Fraction {
  numerator: number;
  denominator: number;
}

export interface ScoringFormula {
  version: string;
  description: string;
  /** sum = total of the answers, count = number of answers. */
  score(sum: number, count: number): Fraction;
}

/** Pinnacle's approved formula: (average answer − 1) ÷ 4 × 100. All 1s = 0, all 5s = 100. */
export const RESCALED_V1: ScoringFormula = {
  version: "rescaled-v1",
  description: "(average answer − 1) ÷ 4 × 100",
  // (sum ÷ count − 1) ÷ 4 × 100  =  25 × (sum − count) ÷ count
  score: (sum, count) => ({ numerator: 25 * (sum - count), denominator: count }),
};

/** Evolve's old formula: sum ÷ maximum possible, as a percentage. All 1s = 20. Kept for comparison only. */
export const EVOLVE_LEGACY: ScoringFormula = {
  version: "evolve-legacy",
  description: "sum of answers ÷ maximum possible × 100",
  // sum ÷ (5 × count) × 100  =  20 × sum ÷ count
  score: (sum, count) => ({ numerator: 20 * sum, denominator: count }),
};

export const FORMULAS: Record<string, ScoringFormula> = {
  [RESCALED_V1.version]: RESCALED_V1,
  [EVOLVE_LEGACY.version]: EVOLVE_LEGACY,
};

/** The formula used for new scores. Changing this is a Pinnacle decision. */
export const CURRENT_FORMULA = RESCALED_V1;
