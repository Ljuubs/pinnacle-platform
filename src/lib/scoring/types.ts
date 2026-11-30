// Shapes of the data the scoring engine works with.
// These mirror the files in `content/` today and the database tables later.

export type DomainId = string;
export type QuestionId = string;

export interface Question {
  id: QuestionId;
  section: string;
  domain: DomainId;
  text: string;
  /** When true, the answer is flipped (1 becomes 5, 2 becomes 4, and so on). */
  reverse_scored: boolean;
}

export interface Domain {
  id: DomainId;
  name: string;
  section: string;
  /** Which end is healthy. Neuroticism is the exception: a high score is one to watch. */
  high_score_is_healthy: boolean;
}

/** One client's answer to one question, on the 1–5 agreement scale. */
export interface Answer {
  question: QuestionId;
  answer: number;
}

/** Five narratives per domain, one for each score range, lowest range first. */
export type NarrativeLibrary = Record<DomainId, string[]>;

/** Score ranges 1 to 5: ≤20, >20–40, >40–60, >60–80, >80. */
export type ScoreRange = 1 | 2 | 3 | 4 | 5;

export interface DomainResult {
  domain: DomainId;
  /** Which formula produced this score, so old scores stay explainable if the formula changes. */
  formulaVersion: string;
  questionCount: number;
  /** Sum of the answers after any reverse scoring. */
  rawSum: number;
  /** The exact score from 0 to 100. Used to choose the score range. */
  score: number;
  /** The score to the nearest tenth (for example 12.5), for display only. */
  displayScore: number;
  range: ScoreRange;
  narrative: string;
}
