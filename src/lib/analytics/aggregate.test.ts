import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { RESCALED_V1, type Domain } from "../scoring/index.ts";
import { changeToTenth, formatChange, matchPairs, summarise, type RawDomainScore, type ScoredPair } from "./aggregate.ts";

const domains: Domain[] = [
  { id: "purposeful", name: "Purposeful", section: "Outer Leadership", high_score_is_healthy: true },
  { id: "neuroticism", name: "Neuroticism", section: "Inner Leadership", high_score_is_healthy: false },
];

/** Raw scores for both domains from their raw sums (4 questions each). */
const raw = (purposeful: number, neuroticism: number): RawDomainScore[] => [
  { domainId: "purposeful", rawSum: purposeful, questionCount: 4 },
  { domainId: "neuroticism", rawSum: neuroticism, questionCount: 4 },
];

describe("matching pre- and post-program assessments", () => {
  const campaigns = [
    { id: "jan-pre", cohort_id: "jan", kind: "pre" as const },
    { id: "jan-post", cohort_id: "jan", kind: "post" as const },
    { id: "mar-pre", cohort_id: "mar", kind: "pre" as const },
  ];
  const a = (id: string, campaign: string, client: string, respondent = client) => ({
    id,
    campaign_id: campaign,
    subject_client_id: client,
    respondent_client_id: respondent,
  });

  test("only clients who submitted both count", () => {
    const { pairs, counts } = matchPairs(campaigns, [
      a("1", "jan-pre", "ann"),
      a("2", "jan-post", "ann"),
      a("3", "jan-pre", "ben"), // dropped out after the pre-program assessment
      a("4", "jan-post", "cal"), // no pre-program assessment
      a("5", "mar-pre", "ann"), // a later cohort, no post-program campaign yet
    ]);
    assert.deepEqual(pairs, [{ cohortId: "jan", preAssessmentId: "1", postAssessmentId: "2" }]);
    assert.deepEqual(counts.get("jan"), { preSubmitted: 2, postSubmitted: 2, matched: 1 });
    assert.deepEqual(counts.get("mar"), { preSubmitted: 1, postSubmitted: 0, matched: 0 });
  });

  test("a pair never crosses cohorts", () => {
    const { pairs } = matchPairs(
      [...campaigns, { id: "mar-post", cohort_id: "mar", kind: "post" as const }],
      [a("1", "jan-pre", "ann"), a("2", "mar-post", "ann")],
    );
    assert.deepEqual(pairs, []);
  });

  test("feedback about a client from someone else (360°) is left out", () => {
    const { pairs, counts } = matchPairs(campaigns, [a("1", "jan-pre", "ann"), a("2", "jan-post", "ann", "colleague")]);
    assert.deepEqual(pairs, []);
    assert.equal(counts.get("jan")!.postSubmitted, 0);
  });

  test("two submissions by one client in one campaign are refused", () => {
    assert.throws(() => matchPairs(campaigns, [a("1", "jan-pre", "ann"), a("2", "jan-pre", "ann")]), /two submitted/);
  });
});

describe("group averages", () => {
  test("averages, change and score-range moves", () => {
    // Purposeful: ann 8→16 (25→75), ben 12→12 (50→50). Neuroticism: ann 16→8, ben 4→5.
    const pairs: ScoredPair[] = [
      { pre: raw(8, 16), post: raw(16, 8) },
      { pre: raw(12, 4), post: raw(12, 5) },
    ];
    const summary = summarise(domains, pairs, RESCALED_V1);
    assert.equal(summary.pairs, 2);
    assert.equal(summary.formulaVersion, "rescaled-v1");
    assert.deepEqual(
      summary.sections.map((s) => s.name),
      ["Outer Leadership", "Inner Leadership"],
    );
    const [purposeful] = summary.sections[0].domains;
    assert.equal(purposeful.preAverage, 37.5);
    assert.equal(purposeful.postAverage, 62.5);
    assert.equal(purposeful.change, 25);
    assert.deepEqual([purposeful.rangeUp, purposeful.rangeHeld, purposeful.rangeDown], [1, 1, 0]);

    const [neuroticism] = summary.sections[1].domains;
    // ann 75→25, ben 0→6.25: averages 37.5 and 15.625
    assert.equal(neuroticism.highScoreIsHealthy, false);
    assert.equal(neuroticism.preAverage, 37.5);
    assert.equal(neuroticism.postAverage, 15.6);
    assert.equal(neuroticism.change, -21.9);
    assert.deepEqual([neuroticism.rangeUp, neuroticism.rangeHeld, neuroticism.rangeDown], [0, 1, 1]);
  });

  test("the change is a percentage of each domain's own scale, whatever its number of questions", () => {
    // Purposeful has 4 questions (raw 4 to 20), Neuroticism 10 (raw 10 to 50).
    // Each moves halfway up its scale: 50% of the scale, not 8 or 20 raw points.
    const pair = (p: number, n: number): RawDomainScore[] => [
      { domainId: "purposeful", rawSum: p, questionCount: 4 },
      { domainId: "neuroticism", rawSum: n, questionCount: 10 },
    ];
    const summary = summarise(domains, [{ pre: pair(4, 10), post: pair(12, 30) }], RESCALED_V1);
    const [purposeful] = summary.sections[0].domains;
    const [neuroticism] = summary.sections[1].domains;
    assert.equal(purposeful.change, 50);
    assert.equal(neuroticism.change, 50);
    assert.equal(formatChange(neuroticism.change), "+50.0%");
  });

  test("a score exactly on a range limit stays in the lower range, as on the reports", () => {
    // 5 questions: a sum of 9 scores (9/5 − 1) ÷ 4 × 100 = 20 exactly, which is range 1.
    const five = (sum: number): RawDomainScore[] => [
      { domainId: "purposeful", rawSum: sum, questionCount: 5 },
      { domainId: "neuroticism", rawSum: 5, questionCount: 5 },
    ];
    const s = summarise(domains, [{ pre: five(9), post: five(10) }], RESCALED_V1); // 20 → 25
    const [purposeful] = s.sections[0].domains;
    assert.deepEqual([purposeful.rangeUp, purposeful.rangeHeld, purposeful.rangeDown], [1, 0, 0]);
    const held = summarise(domains, [{ pre: five(8), post: five(9) }], RESCALED_V1); // 15 → 20
    assert.equal(held.sections[0].domains[0].rangeHeld, 1);
  });

  test("averages are exact: a halfway average rounds up, never down by decimal error", () => {
    // 16 questions: a sum of 20 scores 6.25 and a sum of 28 scores 18.75; their average is exactly 12.5.
    const sixteen = (sum: number): RawDomainScore[] => [
      { domainId: "purposeful", rawSum: sum, questionCount: 16 },
      { domainId: "neuroticism", rawSum: 16, questionCount: 16 },
    ];
    const s = summarise(domains, [{ pre: sixteen(20), post: sixteen(16) }, { pre: sixteen(28), post: sixteen(16) }], RESCALED_V1);
    const [purposeful] = s.sections[0].domains;
    assert.equal(purposeful.preAverage, 12.5); // (6.25 + 18.75) / 2
    assert.equal(purposeful.change, -12.5);
  });

  test("scores follow the formula given, not the one stored", () => {
    const s = summarise(domains, [{ pre: raw(8, 4), post: raw(12, 4) }], {
      version: "test-double",
      description: "twice the rescaled score, capped",
      score: (sum, count) => ({ numerator: Math.min(100 * count, 50 * (sum - count)), denominator: count }),
    });
    assert.equal(s.formulaVersion, "test-double");
    assert.equal(s.sections[0].domains[0].preAverage, 50);
    assert.equal(s.sections[0].domains[0].postAverage, 100);
  });

  test("no pairs gives zeros, never an error", () => {
    const s = summarise(domains, []);
    assert.equal(s.pairs, 0);
    assert.equal(s.sections[0].domains[0].preAverage, 0);
    assert.equal(s.sections[0].domains[0].rangeHeld, 0);
  });

  test("incomplete or mismatched scores are refused", () => {
    assert.throws(() => summarise(domains, [{ pre: raw(8, 8).slice(0, 1), post: raw(8, 8) }]), /no score for domain "neuroticism"/);
    assert.throws(
      () => summarise(domains, [{ pre: [...raw(8, 8), { domainId: "extra", rawSum: 4, questionCount: 4 }], post: raw(8, 8) }]),
      /unknown domain/,
    );
    assert.throws(
      () => summarise(domains, [{ pre: raw(8, 8), post: [{ domainId: "purposeful", rawSum: 10, questionCount: 5 }, raw(8, 8)[1]] }]),
      /different numbers of questions/,
    );
  });

  test("the summary holds no client or assessment identifiers", () => {
    const s = summarise(domains, [{ pre: raw(8, 8), post: raw(12, 8) }]);
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
          keys.add(k);
          walk(x);
        }
    };
    walk(s);
    for (const k of keys) assert.doesNotMatch(k, /client|assessment|assignment|answer/i);
  });
});

describe("showing changes", () => {
  test("halves round away from zero, so rises and falls match", () => {
    assert.equal(changeToTenth({ numerator: 9, denominator: 4 }), 2.3);
    assert.equal(changeToTenth({ numerator: -9, denominator: 4 }), -2.3);
    assert.equal(changeToTenth({ numerator: 0, denominator: 7 }), 0);
  });

  test("signs", () => {
    assert.equal(formatChange(12.5), "+12.5%");
    assert.equal(formatChange(-3), "−3.0%");
    assert.equal(formatChange(0), "0.0%");
  });
});
