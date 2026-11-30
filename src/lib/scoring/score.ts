// The scoring engine: turns a client's answers into domain scores, score ranges
// and narratives. Pure functions only (no database, no network), so every rule
// can be tested in isolation.

import { CURRENT_FORMULA, SCALE_MAX, SCALE_MIN, type ScoringFormula } from "./formulas.ts";
import { narrativeFor } from "./narratives.ts";
import { rangeForFraction, displayToTenth } from "./ranges.ts";
import type { Answer, Domain, DomainResult, NarrativeLibrary, Question, QuestionId } from "./types.ts";

export class AnswerError extends Error {
  name = "AnswerError";
}

/** Flips a reverse-scored answer: 1↔5, 2↔4, 3 stays 3. */
export function effectiveAnswer(question: Question, answer: number): number {
  return question.reverse_scored ? SCALE_MIN + SCALE_MAX - answer : answer;
}

/**
 * Checks the answers are complete and valid for this question set:
 * every question answered exactly once, every answer a whole number from 1 to 5.
 */
export function validateAnswers(questions: Question[], answers: Answer[]): Map<QuestionId, number> {
  const known = new Set(questions.map((q) => q.id));
  const byQuestion = new Map<QuestionId, number>();
  for (const { question, answer } of answers) {
    if (!known.has(question)) throw new AnswerError(`Answer given for unknown question "${question}".`);
    if (byQuestion.has(question)) throw new AnswerError(`Question "${question}" answered more than once.`);
    if (!Number.isInteger(answer) || answer < SCALE_MIN || answer > SCALE_MAX) {
      throw new AnswerError(`Answer to "${question}" must be a whole number from ${SCALE_MIN} to ${SCALE_MAX}.`);
    }
    byQuestion.set(question, answer);
  }
  const missing = questions.filter((q) => !byQuestion.has(q.id)).map((q) => q.id);
  if (missing.length) throw new AnswerError(`Missing answers: ${missing.join(", ")}.`);
  return byQuestion;
}

export interface ScoreInput {
  domains: Domain[];
  questions: Question[];
  narratives: NarrativeLibrary;
  answers: Answer[];
  formula?: ScoringFormula;
}

/** A domain's score without its narrative. */
export type DomainScore = Omit<DomainResult, "narrative">;

/**
 * Scores every domain, without choosing narratives. Used where narratives
 * are not available, such as when a client submits (clients cannot read the
 * narrative library). Results come back in the order the domains are listed.
 */
export function scoreDomains(input: Omit<ScoreInput, "narratives">): DomainScore[] {
  const { domains, questions, answers, formula = CURRENT_FORMULA } = input;
  const byQuestion = validateAnswers(questions, answers);
  const domainIds = new Set(domains.map((d) => d.id));
  for (const q of questions) {
    if (!domainIds.has(q.domain)) throw new Error(`Question "${q.id}" belongs to unknown domain "${q.domain}".`);
  }

  return domains.map((domain) => {
    const domainQuestions = questions.filter((q) => q.domain === domain.id);
    if (domainQuestions.length === 0) throw new Error(`Domain "${domain.id}" has no questions.`);
    const rawSum = domainQuestions.reduce((sum, q) => sum + effectiveAnswer(q, byQuestion.get(q.id)!), 0);
    const fraction = formula.score(rawSum, domainQuestions.length);
    return {
      domain: domain.id,
      formulaVersion: formula.version,
      questionCount: domainQuestions.length,
      rawSum,
      score: fraction.numerator / fraction.denominator,
      displayScore: displayToTenth(fraction),
      range: rangeForFraction(fraction),
    };
  });
}

/** Scores every domain and picks each one's narrative. Results come back in the order the domains are listed. */
export function scoreAssessment(input: ScoreInput): DomainResult[] {
  return scoreDomains(input).map((result) => ({
    ...result,
    narrative: narrativeFor(input.narratives, result.domain, result.range),
  }));
}
