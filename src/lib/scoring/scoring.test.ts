// Automated tests for the scoring engine. Run with: npm test

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import questionFile from "../../../content/questions-current.json" with { type: "json" };
import narrativeFile from "../../../content/narratives-v17.json" with { type: "json" };
import mikeFixture from "../../../content/fixtures/mike-evolve-pre-2026-11-18.json" with { type: "json" };

import {
  AnswerError,
  CURRENT_FORMULA,
  displayToTenth,
  EVOLVE_LEGACY,
  RESCALED_V1,
  effectiveAnswer,
  narrativeFor,
  rangeForFraction,
  rangeForScore,
  scoreAssessment,
  type Answer,
  type Domain,
  type NarrativeLibrary,
  type Question,
  type ScoreRange,
} from "./index.ts";

const questions = questionFile.questions as Question[];
const domains = narrativeFile.domains as Domain[];
const narratives = narrativeFile.narratives as NarrativeLibrary;
const mikeAnswers = mikeFixture.answers as Answer[];

/** Every question answered with the same value. */
const allAnswered = (value: number): Answer[] => questions.map((q) => ({ question: q.id, answer: value }));

/** Independent, deliberately simple statement of the range rule, to check the engine against. */
function expectedRange(score: number): ScoreRange {
  if (score <= 20) return 1;
  if (score <= 40) return 2;
  if (score <= 60) return 3;
  if (score <= 80) return 4;
  return 5;
}

describe("content files", () => {
  test("70 questions, each in a known domain, with unique ids", () => {
    assert.equal(questions.length, 70);
    assert.equal(new Set(questions.map((q) => q.id)).size, 70);
    const ids = new Set(domains.map((d) => d.id));
    for (const q of questions) assert.ok(ids.has(q.domain), `${q.id} has unknown domain ${q.domain}`);
  });

  test("17 domains, each with at least one question", () => {
    assert.equal(domains.length, 17);
    for (const d of domains) assert.ok(questions.some((q) => q.domain === d.id), `${d.id} has no questions`);
  });

  test("85 narratives: 5 distinct, non-empty texts for every domain", () => {
    assert.deepEqual(Object.keys(narratives).sort(), domains.map((d) => d.id).sort());
    for (const d of domains) {
      const set = narratives[d.id];
      assert.equal(set.length, 5, d.id);
      for (const text of set) assert.ok(text.trim().length > 50, `${d.id} has a short or empty narrative`);
      assert.equal(new Set(set).size, 5, `${d.id} has a repeated narrative`);
    }
  });

  test("only Neuroticism has high score as the end to watch", () => {
    const watch = domains.filter((d) => !d.high_score_is_healthy).map((d) => d.id);
    assert.deepEqual(watch, ["neuroticism"]);
  });

  test("no question is reverse-scored today", () => {
    assert.ok(questions.every((q) => q.reverse_scored === false));
  });
});

describe("score ranges", () => {
  test("boundaries: exactly 20, 40, 60, 80 stay in the lower range", () => {
    assert.equal(rangeForScore(0), 1);
    assert.equal(rangeForScore(20), 1);
    assert.equal(rangeForScore(21), 2);
    assert.equal(rangeForScore(40), 2);
    assert.equal(rangeForScore(41), 3);
    assert.equal(rangeForScore(60), 3);
    assert.equal(rangeForScore(61), 4);
    assert.equal(rangeForScore(80), 4);
    assert.equal(rangeForScore(81), 5);
    assert.equal(rangeForScore(100), 5);
  });

  test("chosen from the exact score, not the rounded one", () => {
    // 20.04 displays as 20.0, but it is above 20, so it is range 2.
    assert.equal(rangeForFraction({ numerator: 2004, denominator: 100 }), 2);
    assert.equal(displayToTenth({ numerator: 2004, denominator: 100 }), 20);
    // 80.0 exactly is range 4.
    assert.equal(rangeForFraction({ numerator: 800, denominator: 10 }), 4);
  });

  test("scores are exact, with no decimal rounding error", () => {
    // Plain decimals give (2.2 − 1) ÷ 4 × 100 = 30.000000000000004.
    assert.notEqual(((11 / 5 - 1) / 4) * 100, 30);
    const f = RESCALED_V1.score(11, 5);
    assert.equal(f.numerator / f.denominator, 30);
  });

  test("a score landing exactly on a limit stays in the lower range, for any question count up to 20", () => {
    for (let n = 1; n <= 20; n++) {
      for (let sum = n; sum <= 5 * n; sum++) {
        const f = RESCALED_V1.score(sum, n);
        const exact = (25 * (sum - n)) / n;
        assert.equal(rangeForFraction(f), expectedRange(exact), `${n} questions, total ${sum}`);
      }
    }
  });

  test("scores outside 0 to 100 are rejected", () => {
    assert.throws(() => rangeForScore(-1), RangeError);
    assert.throws(() => rangeForScore(101), RangeError);
    assert.throws(() => rangeForScore(50.5), RangeError);
  });
});

describe("display to the nearest tenth", () => {
  test("whole and tenth scores show unchanged; hundredths round to a tenth, halves up", () => {
    const show = (numerator: number, denominator: number) => displayToTenth({ numerator, denominator });
    assert.equal(show(50, 1), 50);
    assert.equal(show(125, 10), 12.5);
    assert.equal(show(625, 100), 6.3);
    assert.equal(show(1875, 100), 18.8);
    assert.equal(show(3125, 100), 31.3);
    assert.equal(show(100, 3), 33.3);
    assert.equal(show(200, 3), 66.7);
    assert.equal(show(0, 1), 0);
    assert.equal(show(100, 1), 100);
  });

  test("every possible score in today's question set displays within 0.05 of its exact value", () => {
    for (const n of [2, 4, 5, 10]) {
      for (let sum = n; sum <= 5 * n; sum++) {
        const f = RESCALED_V1.score(sum, n);
        const shown = displayToTenth(f);
        assert.ok(Math.abs(shown - f.numerator / f.denominator) <= 0.05 + 1e-9, `${n} questions, total ${sum}`);
        assert.equal(Math.round(shown * 10), shown * 10, "has at most one decimal place");
      }
    }
  });
});

describe("formulas", () => {
  test("the current formula is the approved rescaled one", () => {
    assert.equal(CURRENT_FORMULA.version, "rescaled-v1");
  });

  test("rescaled: all 1s = 0, all 3s = 50, all 5s = 100", () => {
    for (const [value, expected] of [[1, 0], [3, 50], [5, 100]]) {
      const results = scoreAssessment({ domains, questions, narratives, answers: allAnswered(value) });
      for (const r of results) assert.equal(r.score, expected, `${r.domain} with all ${value}s`);
    }
  });

  test("Evolve legacy: all 1s = 20, which is why the lowest range was almost never shown", () => {
    const results = scoreAssessment({ domains, questions, narratives, answers: allAnswered(1), formula: EVOLVE_LEGACY });
    for (const r of results) assert.equal(r.score, 20);
    const nearlyAllOnes = allAnswered(1).map((a, i) => (i === 0 ? { ...a, answer: 2 } : a));
    const r = scoreAssessment({ domains, questions, narratives, answers: nearlyAllOnes, formula: EVOLVE_LEGACY });
    // A single 2 lifts its domain out of the lowest range under the old formula.
    assert.equal(r.find((x) => x.domain === questions[0].domain)!.range, 2);
  });

  test("every result records the formula that produced it", () => {
    const results = scoreAssessment({ domains, questions, narratives, answers: mikeAnswers });
    for (const r of results) assert.equal(r.formulaVersion, "rescaled-v1");
  });
});

describe("Mike's Evolve pre-program answers (18 Nov 2026)", () => {
  test("the legacy formula reproduces all 17 of Evolve's scores exactly", () => {
    const results = scoreAssessment({ domains, questions, narratives, answers: mikeAnswers, formula: EVOLVE_LEGACY });
    const expected = mikeFixture.expected_evolve_scores_old_formula as Record<string, number>;
    assert.equal(results.length, 17);
    for (const r of results) assert.equal(r.score, expected[r.domain], r.domain);
  });

  test("the rescaled formula gives (old − 20) × 1.25 for every domain", () => {
    const results = scoreAssessment({ domains, questions, narratives, answers: mikeAnswers });
    const old = mikeFixture.expected_evolve_scores_old_formula as Record<string, number>;
    for (const r of results) assert.equal(r.score, (old[r.domain] - 20) * 1.25, r.domain);
  });

  test("spot checks under the rescaled formula", () => {
    const byDomain = Object.fromEntries(
      scoreAssessment({ domains, questions, narratives, answers: mikeAnswers }).map((r) => [r.domain, r]),
    );
    assert.equal(byDomain["agreeableness"].score, 100);
    assert.equal(byDomain["agreeableness"].range, 5);
    assert.equal(byDomain["neuroticism"].score, 12.5);
    assert.equal(byDomain["neuroticism"].displayScore, 12.5);
    assert.equal(byDomain["neuroticism"].range, 1);
    assert.equal(byDomain["anxiety-stress"].score, 6.25);
    assert.equal(byDomain["anxiety-stress"].displayScore, 6.3);
    assert.equal(byDomain["anxiety-stress"].range, 1);
    assert.equal(byDomain["extraversion"].score, 50);
    assert.equal(byDomain["extraversion"].range, 3);
    assert.equal(byDomain["execution-excellence"].score, 75);
    assert.equal(byDomain["execution-excellence"].range, 4);
  });
});

describe("narratives always match the score range", () => {
  test("narrativeFor returns the text for the given range", () => {
    for (const d of domains) {
      for (const range of [1, 2, 3, 4, 5] as ScoreRange[]) {
        assert.equal(narrativeFor(narratives, d.id, range), narratives[d.id][range - 1]);
      }
    }
  });

  test("every possible domain total, in every domain, under both formulas", () => {
    // Walk each domain through every reachable total (all 1s up to all 5s),
    // and check the narrative is the one for the independently computed range.
    for (const formula of [RESCALED_V1, EVOLVE_LEGACY]) {
      for (const d of domains) {
        const domainQuestions = questions.filter((q) => q.domain === d.id);
        const n = domainQuestions.length;
        for (let extra = 0; extra <= 4 * n; extra++) {
          // Start everyone on 3, then set this domain so its total is n + extra.
          const answers = allAnswered(3).map((a) => {
            const idx = domainQuestions.findIndex((q) => q.id === a.question);
            if (idx === -1) return a;
            const base = Math.floor(extra / n);
            return { ...a, answer: 1 + base + (idx < extra % n ? 1 : 0) };
          });
          const r = scoreAssessment({ domains, questions, narratives, answers, formula }).find((x) => x.domain === d.id)!;
          assert.equal(r.rawSum, n + extra);
          const range = expectedRange(r.score);
          assert.equal(r.range, range, `${formula.version} ${d.id} total ${n + extra}`);
          assert.equal(r.narrative, narratives[d.id][range - 1], `${formula.version} ${d.id} total ${n + extra}`);
        }
      }
    }
  });

  test("a missing or incomplete narrative set is an error, never a blank report", () => {
    assert.throws(() => narrativeFor({}, "openness", 3));
    assert.throws(() => narrativeFor({ openness: ["a", "b", "c", "d"] }, "openness", 3));
    assert.throws(() => narrativeFor({ openness: ["a", "b", " ", "d", "e"] }, "openness", 3));
  });
});

describe("answers", () => {
  test("reverse scoring flips 1↔5 and 2↔4, and leaves 3", () => {
    const q: Question = { ...questions[0], reverse_scored: true };
    assert.deepEqual([1, 2, 3, 4, 5].map((a) => effectiveAnswer(q, a)), [5, 4, 3, 2, 1]);
    assert.equal(effectiveAnswer(questions[0], 2), 2);
  });

  test("turning on reverse scoring for a question changes its domain score", () => {
    const flipped = questions.map((q) => (q.id === "q01" ? { ...q, reverse_scored: true } : q));
    const before = scoreAssessment({ domains, questions, narratives, answers: mikeAnswers });
    const after = scoreAssessment({ domains, questions: flipped, narratives, answers: mikeAnswers });
    const d = questions[0].domain;
    // q01 was answered 4; reversed it counts as 2, so the total drops by 2.
    assert.equal(after.find((r) => r.domain === d)!.rawSum, before.find((r) => r.domain === d)!.rawSum - 2);
  });

  test("incomplete, duplicate, unknown or out-of-scale answers are rejected", () => {
    const score = (answers: Answer[]) => scoreAssessment({ domains, questions, narratives, answers });
    assert.throws(() => score(mikeAnswers.slice(1)), AnswerError);
    assert.throws(() => score([...mikeAnswers, mikeAnswers[0]]), AnswerError);
    assert.throws(() => score([...mikeAnswers, { question: "q99", answer: 3 }]), AnswerError);
    for (const bad of [0, 6, 2.5, Number.NaN]) {
      assert.throws(() => score(mikeAnswers.map((a, i) => (i === 0 ? { ...a, answer: bad } : a))), AnswerError);
    }
  });
});
