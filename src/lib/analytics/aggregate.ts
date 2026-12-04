// Aggregate analytics: how clients as a group move on each domain from the
// pre-program to the post-program assessment. Pure functions only (no
// database, no network), so every rule is tested in aggregate.test.ts.
//
// The rules (Phase 1 blueprint, "Aggregate analytics"):
// - Only matched pairs count: a client is included only if they submitted
//   both the pre- and the post-program assessment of the same cohort, so
//   people who drop out do not distort the picture.
// - Group averages only: nothing here names or returns an individual client.
// - Built on stored raw data: each score is worked out again from the stored
//   raw sum of the answers with the current formula, so the page follows any
//   future formula change by itself.

import {
  CURRENT_FORMULA,
  displayToTenth,
  rangeForFraction,
  type Domain,
  type Fraction,
  type ScoreRange,
  type ScoringFormula,
} from "../scoring/index.ts";

// ---------------------------------------------------------------------------
// Matching pre- and post-program assessments into pairs.

export interface CampaignRow {
  id: string;
  cohort_id: string;
  kind: "pre" | "post";
}

export interface SubmittedAssessmentRow {
  id: string;
  campaign_id: string;
  subject_client_id: string;
  respondent_client_id: string;
}

export interface MatchedPair {
  cohortId: string;
  preAssessmentId: string;
  postAssessmentId: string;
}

export interface CohortCounts {
  /** Clients who submitted the pre-program assessment. */
  preSubmitted: number;
  /** Clients who submitted the post-program assessment. */
  postSubmitted: number;
  /** Clients who submitted both: the only ones the averages use. */
  matched: number;
}

/**
 * Pairs each client's submitted pre-program assessment with their submitted
 * post-program assessment from the same cohort. Only self-assessments count
 * (the client answering about themselves), so 360° feedback added later
 * never mixes into these averages. Assessments must already be submitted.
 */
export function matchPairs(
  campaigns: CampaignRow[],
  submitted: SubmittedAssessmentRow[],
): { pairs: MatchedPair[]; counts: Map<string, CohortCounts> } {
  const campaignById = new Map(campaigns.map((c) => [c.id, c]));
  // cohort → kind → client → assessment id
  const byCohort = new Map<string, { pre: Map<string, string>; post: Map<string, string> }>();
  for (const c of campaigns) {
    if (!byCohort.has(c.cohort_id)) byCohort.set(c.cohort_id, { pre: new Map(), post: new Map() });
  }
  for (const a of submitted) {
    if (a.subject_client_id !== a.respondent_client_id) continue;
    const campaign = campaignById.get(a.campaign_id);
    if (!campaign) continue;
    const slot = byCohort.get(campaign.cohort_id)![campaign.kind];
    if (slot.has(a.subject_client_id)) {
      throw new Error("A client has two submitted assessments in one campaign.");
    }
    slot.set(a.subject_client_id, a.id);
  }

  const pairs: MatchedPair[] = [];
  const counts = new Map<string, CohortCounts>();
  for (const [cohortId, { pre, post }] of byCohort) {
    let matched = 0;
    for (const [client, preId] of pre) {
      const postId = post.get(client);
      if (!postId) continue;
      pairs.push({ cohortId, preAssessmentId: preId, postAssessmentId: postId });
      matched += 1;
    }
    counts.set(cohortId, { preSubmitted: pre.size, postSubmitted: post.size, matched });
  }
  return { pairs, counts };
}

// ---------------------------------------------------------------------------
// Exact arithmetic on fractions, so an average sitting exactly on a halfway
// point (for example 12.25) is never nudged by decimal error.

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

function reduce({ numerator, denominator }: Fraction): Fraction {
  const g = gcd(numerator, denominator);
  return { numerator: numerator / g, denominator: denominator / g };
}

function add(x: Fraction, y: Fraction): Fraction {
  return reduce({
    numerator: x.numerator * y.denominator + y.numerator * x.denominator,
    denominator: x.denominator * y.denominator,
  });
}

function divide(x: Fraction, n: number): Fraction {
  return reduce({ numerator: x.numerator, denominator: x.denominator * n });
}

function subtract(x: Fraction, y: Fraction): Fraction {
  return add(x, { numerator: -y.numerator, denominator: y.denominator });
}

/**
 * A change in score to the nearest tenth. Halves round away from zero, so a
 * rise and a fall of the same size always show the same figure (+2.3 and
 * −2.3 for 2.25).
 */
export function changeToTenth(change: Fraction): number {
  const sign = Math.sign(change.numerator) * Math.sign(change.denominator);
  const size = displayToTenth({ numerator: Math.abs(change.numerator), denominator: Math.abs(change.denominator) });
  return sign < 0 ? -size : size;
}

// ---------------------------------------------------------------------------
// Group averages.

/** One stored domain score's raw facts: the sum of the answers and how many there were. */
export interface RawDomainScore {
  domainId: string;
  rawSum: number;
  questionCount: number;
}

/** A matched pair with each assessment's raw domain scores. */
export interface ScoredPair {
  pre: RawDomainScore[];
  post: RawDomainScore[];
}

export interface DomainSummary {
  id: string;
  name: string;
  section: string;
  highScoreIsHealthy: boolean;
  /** Group average to one decimal place. */
  preAverage: number;
  postAverage: number;
  /** Post average minus pre average, worked out exactly, then to one decimal place. */
  change: number;
  /** How many clients' score ranges went up, stayed the same, or went down. */
  rangeUp: number;
  rangeHeld: number;
  rangeDown: number;
}

export interface SectionSummary {
  name: string;
  domains: DomainSummary[];
}

export interface GroupSummary {
  /** Number of matched pairs the averages are drawn from. */
  pairs: number;
  formulaVersion: string;
  sections: SectionSummary[];
}

function scoresByDomain(scores: RawDomainScore[], domains: Domain[]): Map<string, RawDomainScore> {
  const map = new Map<string, RawDomainScore>();
  for (const s of scores) {
    if (map.has(s.domainId)) throw new Error(`Two scores for domain "${s.domainId}" in one assessment.`);
    map.set(s.domainId, s);
  }
  for (const d of domains) {
    if (!map.has(d.id)) throw new Error(`An assessment has no score for domain "${d.id}".`);
  }
  if (map.size !== domains.length) throw new Error("An assessment has a score for an unknown domain.");
  return map;
}

/**
 * Averages every domain over the matched pairs, and counts how many clients
 * moved up, held or moved down a score range. Domains are listed in the order
 * given (report order), grouped by section. Each score is worked out again
 * from its raw sum with the formula; ranges are chosen from the exact score,
 * as on the reports.
 */
export function summarise(domains: Domain[], pairs: ScoredPair[], formula: ScoringFormula = CURRENT_FORMULA): GroupSummary {
  const zero: Fraction = { numerator: 0, denominator: 1 };
  const totals = new Map(domains.map((d) => [d.id, { pre: zero, post: zero, up: 0, held: 0, down: 0 }]));

  for (const pair of pairs) {
    const pre = scoresByDomain(pair.pre, domains);
    const post = scoresByDomain(pair.post, domains);
    for (const d of domains) {
      const a = pre.get(d.id)!;
      const b = post.get(d.id)!;
      if (a.questionCount !== b.questionCount) {
        throw new Error(`The pre- and post-program scores for "${d.id}" come from different numbers of questions.`);
      }
      const preScore = formula.score(a.rawSum, a.questionCount);
      const postScore = formula.score(b.rawSum, b.questionCount);
      const t = totals.get(d.id)!;
      t.pre = add(t.pre, preScore);
      t.post = add(t.post, postScore);
      const from: ScoreRange = rangeForFraction(preScore);
      const to: ScoreRange = rangeForFraction(postScore);
      if (to > from) t.up += 1;
      else if (to < from) t.down += 1;
      else t.held += 1;
    }
  }

  const sections: SectionSummary[] = [];
  for (const d of domains) {
    let section = sections.find((s) => s.name === d.section);
    if (!section) sections.push((section = { name: d.section, domains: [] }));
    const t = totals.get(d.id)!;
    const n = pairs.length;
    const preAverage = n ? divide(t.pre, n) : zero;
    const postAverage = n ? divide(t.post, n) : zero;
    section.domains.push({
      id: d.id,
      name: d.name,
      section: d.section,
      highScoreIsHealthy: d.high_score_is_healthy,
      preAverage: displayToTenth(preAverage),
      postAverage: displayToTenth(postAverage),
      change: changeToTenth(subtract(postAverage, preAverage)),
      rangeUp: t.up,
      rangeHeld: t.held,
      rangeDown: t.down,
    });
  }
  return { pairs: pairs.length, formulaVersion: formula.version, sections };
}

/**
 * "+12.5%", "−3.0%" (with a true minus sign) or "0.0%", for showing a change.
 * Every domain score is a percentage of that domain's own scale (0 to 100,
 * whatever its number of questions), so a change is a change in percentage
 * of the scale. Shown with % (Mike, 2 and 4 Dec 2026), never as points.
 */
export function formatChange(change: number): string {
  if (change === 0) return "0.0%";
  return `${change > 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}%`;
}
