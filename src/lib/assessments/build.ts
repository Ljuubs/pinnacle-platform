// Turns database rows into what the scoring engine needs, and back again.
// Pure functions only (no database, no network), so every rule is tested in
// build.test.ts. The server code in src/lib/server/ fetches the rows and calls
// these.

import {
  CURRENT_FORMULA,
  narrativeFor,
  scoreAssessment,
  scoreDomains,
  type Answer,
  type Domain,
  type DomainResult,
  type NarrativeLibrary,
  type Question,
  type ScoreRange,
  type ScoringFormula,
} from "../scoring/index.ts";

// Rows as they come from the database (only the columns we use).

export interface SectionRow {
  id: string;
  name: string;
  position: number;
}

export interface DomainRow {
  id: string;
  name: string;
  section_id: string;
  position: number;
  high_score_is_healthy: boolean;
}

export interface QuestionRow {
  id: string; // database id (uuid)
  code: string; // q01, q02 ...
  domain_id: string;
  position: number;
  text: string;
  reverse_scored: boolean;
}

export interface NarrativeRow {
  domain_id: string;
  score_range: number;
  body: string;
}

export interface AnswerRow {
  question_id: string;
  answer: number;
}

export interface DomainScoreRow {
  domain_id: string;
  formula_version: string;
  question_count: number;
  raw_sum: number;
  display_score: number | string;
  score_range: number;
}

export interface Content {
  sections: SectionRow[];
  domains: DomainRow[];
  questions: QuestionRow[];
  narratives: NarrativeRow[];
}

/** The content in the scoring engine's shapes, domains and questions in report order. */
export interface EngineContent {
  domains: Domain[];
  questions: Question[];
  library: NarrativeLibrary;
}

const byPosition = <T extends { position: number }>(rows: T[]) => [...rows].sort((a, b) => a.position - b.position);

/** What scoring needs: everything except the narratives. */
export type ScoringContent = Omit<Content, "narratives">;

function engineDomainsAndQuestions(content: ScoringContent): Omit<EngineContent, "library"> {
  const sectionName = new Map(content.sections.map((s) => [s.id, s.name]));
  const nameOf = (sectionId: string) => {
    const name = sectionName.get(sectionId);
    if (!name) throw new Error(`Unknown section "${sectionId}".`);
    return name;
  };
  const sectionOrder = new Map(content.sections.map((s) => [s.id, s.position]));
  const domains = [...content.domains].sort(
    (a, b) => sectionOrder.get(a.section_id)! - sectionOrder.get(b.section_id)! || a.position - b.position,
  );
  const domainSection = new Map(domains.map((d) => [d.id, d.section_id]));

  return {
    domains: domains.map((d) => ({
      id: d.id,
      name: d.name,
      section: nameOf(d.section_id),
      high_score_is_healthy: d.high_score_is_healthy,
    })),
    questions: byPosition(content.questions).map((q) => {
      const section = domainSection.get(q.domain_id);
      if (!section) throw new Error(`Question "${q.code}" belongs to unknown domain "${q.domain_id}".`);
      return { id: q.code, section: nameOf(section), domain: q.domain_id, text: q.text, reverse_scored: q.reverse_scored };
    }),
  };
}

export function toEngineContent(content: Content): EngineContent {
  const engine = engineDomainsAndQuestions(content);
  const library: NarrativeLibrary = {};
  for (const d of engine.domains) {
    const texts = content.narratives.filter((n) => n.domain_id === d.id).sort((a, b) => a.score_range - b.score_range);
    if (texts.length !== 5 || texts.some((n, i) => n.score_range !== i + 1)) {
      throw new Error(`Domain "${d.id}" needs one narrative for each of the 5 score ranges.`);
    }
    library[d.id] = texts.map((n) => n.body);
  }
  return { ...engine, library };
}

/**
 * Reads a submitted survey form. Each question's answer arrives under its
 * code (q01 ...). Anything that is not a whole number from 1 to 5 is left as
 * given, so the scoring engine rejects it with a clear message.
 */
export function answersFromForm(questions: QuestionRow[], form: { get(name: string): unknown }): Answer[] {
  return questions.map((q) => {
    const raw = form.get(q.code);
    const answer = typeof raw === "string" && /^[0-9]+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
    return { question: q.code, answer };
  });
}

/** What the database's submit_assessment step takes: raw answers and one score per domain. */
export interface Submission {
  answers: { question_id: string; answer: number }[];
  scores: {
    domain_id: string;
    formula_version: string;
    question_count: number;
    raw_sum: number;
    display_score: number;
    score_range: ScoreRange;
  }[];
}

/** Scores the answers with the tested engine and shapes them for saving. */
export function buildSubmission(
  content: ScoringContent,
  answers: Answer[],
  formula: ScoringFormula = CURRENT_FORMULA,
): Submission {
  const engine = engineDomainsAndQuestions(content);
  const results = scoreDomains({ domains: engine.domains, questions: engine.questions, answers, formula });
  const idOf = new Map(content.questions.map((q) => [q.code, q.id]));
  return {
    answers: answers.map((a) => ({ question_id: idOf.get(a.question)!, answer: a.answer })),
    scores: results.map((r) => ({
      domain_id: r.domain,
      formula_version: r.formulaVersion,
      question_count: r.questionCount,
      raw_sum: r.rawSum,
      display_score: r.displayScore,
      score_range: r.range,
    })),
  };
}

export class ReportCheckError extends Error {
  name = "ReportCheckError";
}

export interface ReportDomain {
  id: string;
  name: string;
  highScoreIsHealthy: boolean;
  displayScore: number;
  range: ScoreRange;
  narrative: string;
}

export interface ReportSection {
  name: string;
  domains: ReportDomain[];
}

export interface ReportAppendixItem {
  code: string;
  section: string;
  domain: string;
  text: string;
  answer: number;
}

export interface PlainReport {
  formulaVersion: string;
  sections: ReportSection[];
  appendix: ReportAppendixItem[];
}

/**
 * Builds the plain report from stored scores, and checks them on the way:
 * the scores are worked out again from the raw answers, and the report is
 * refused if anything disagrees. So a narrative on screen always matches its
 * score range, even if a stored row were wrong.
 */
export function buildReport(
  content: Content,
  answerRows: AnswerRow[],
  scoreRows: DomainScoreRow[],
  formula: ScoringFormula = CURRENT_FORMULA,
): PlainReport {
  const engine = toEngineContent(content);
  const codeOf = new Map(content.questions.map((q) => [q.id, q.code]));
  const answers: Answer[] = answerRows.map((a) => {
    const code = codeOf.get(a.question_id);
    if (!code) throw new ReportCheckError("An answer refers to a question outside this question set.");
    return { question: code, answer: a.answer };
  });
  const results = scoreAssessment({ domains: engine.domains, questions: engine.questions, narratives: engine.library, answers, formula });

  const stored = scoreRows.filter((s) => s.formula_version === formula.version);
  if (stored.length !== results.length) {
    throw new ReportCheckError(`Expected ${results.length} stored scores under ${formula.version}, found ${stored.length}.`);
  }
  const resultFor = new Map<string, DomainResult>(results.map((r) => [r.domain, r]));

  for (const row of stored) {
    const r = resultFor.get(row.domain_id);
    if (!r) throw new ReportCheckError(`A stored score is for unknown domain "${row.domain_id}".`);
    const same =
      row.question_count === r.questionCount &&
      row.raw_sum === r.rawSum &&
      Number(row.display_score) === r.displayScore &&
      row.score_range === r.range;
    if (!same) throw new ReportCheckError(`The stored score for "${row.domain_id}" does not match its answers.`);
  }

  const sections: ReportSection[] = [];
  for (const d of engine.domains) {
    const r = resultFor.get(d.id)!;
    let section = sections.find((s) => s.name === d.section);
    if (!section) sections.push((section = { name: d.section, domains: [] }));
    section.domains.push({
      id: d.id,
      name: d.name,
      highScoreIsHealthy: d.high_score_is_healthy,
      displayScore: r.displayScore,
      range: r.range,
      narrative: narrativeFor(engine.library, d.id, r.range),
    });
  }

  const answerFor = new Map(answers.map((a) => [a.question, a.answer]));
  const domainName = new Map(engine.domains.map((d) => [d.id, d.name]));
  return {
    formulaVersion: formula.version,
    sections,
    appendix: engine.questions.map((q) => ({
      code: q.id,
      section: q.section,
      domain: domainName.get(q.domain)!,
      text: q.text,
      answer: answerFor.get(q.id)!,
    })),
  };
}

/**
 * Narrows the content to the report sections the viewer may see, judged by
 * which scores the database returned to them (an Admin sees all four; a
 * coach sees only the sections an Admin opened to them). Every domain of a
 * visible section must have a score, since access is granted section by
 * section. Returns null when no section is visible.
 */
export function visibleContent(content: Content, scoreRows: DomainScoreRow[]): Content | null {
  const scored = new Set(scoreRows.map((s) => s.domain_id));
  const sectionOf = new Map(content.domains.map((d) => [d.id, d.section_id]));
  const visible = new Set<string>();
  for (const id of scored) {
    const section = sectionOf.get(id);
    if (!section) throw new ReportCheckError(`A stored score is for unknown domain "${id}".`);
    visible.add(section);
  }
  if (visible.size === 0) return null;
  const domains = content.domains.filter((d) => visible.has(d.section_id));
  const missing = domains.filter((d) => !scored.has(d.id));
  if (missing.length) {
    throw new ReportCheckError(`Scores are missing for ${missing.map((d) => d.id).join(", ")}.`);
  }
  const domainIds = new Set(domains.map((d) => d.id));
  return {
    sections: content.sections.filter((s) => visible.has(s.id)),
    domains,
    questions: content.questions.filter((q) => domainIds.has(q.domain_id)),
    narratives: content.narratives.filter((n) => domainIds.has(n.domain_id)),
  };
}

/** "Above 20 up to 40" style description of a score range, for the plain report. */
export function describeRange(range: ScoreRange): string {
  return ["20 or below", "above 20, up to 40", "above 40, up to 60", "above 60, up to 80", "above 80"][range - 1];
}

/** A domain on the post-program report: the post score, with the pre score beside it. */
export interface PairedDomain extends ReportDomain {
  /** The same domain's pre-program result, or null when there is none to show. */
  pre: { displayScore: number; range: ScoreRange } | null;
}

export interface PairedSection {
  name: string;
  domains: PairedDomain[];
}

export interface PairedAppendixItem extends ReportAppendixItem {
  preAnswer: number | null;
}

export interface PairedReport {
  formulaVersion: string;
  sections: PairedSection[];
  appendix: PairedAppendixItem[];
  /** False when the client has no submitted pre-program assessment to compare with. */
  hasPre: boolean;
}

/**
 * Puts a client's post-program report beside their pre-program one. Both
 * must already have been built (and so checked against their raw answers)
 * by buildReport. Every score, score range and narrative comes from the
 * post-program report: the narrative is chosen by the post score only. The
 * pre-program report adds only its score, range and answer for comparison.
 * Refused if the two do not cover the same domains and questions under the
 * same formula, since the comparison would then be meaningless.
 */
export function pairReports(post: PlainReport, pre: PlainReport | null): PairedReport {
  if (!pre) {
    return {
      ...post,
      hasPre: false,
      sections: post.sections.map((s) => ({ ...s, domains: s.domains.map((d) => ({ ...d, pre: null })) })),
      appendix: post.appendix.map((q) => ({ ...q, preAnswer: null })),
    };
  }
  if (pre.formulaVersion !== post.formulaVersion) {
    throw new ReportCheckError("The pre- and post-program scores use different formulas.");
  }
  const preDomain = new Map(pre.sections.flatMap((s) => s.domains.map((d) => [d.id, d])));
  const postIds = post.sections.flatMap((s) => s.domains.map((d) => d.id));
  if (postIds.length !== preDomain.size || postIds.some((id) => !preDomain.has(id))) {
    throw new ReportCheckError("The pre- and post-program reports do not cover the same domains.");
  }
  const preAnswer = new Map(pre.appendix.map((q) => [q.code, q.answer]));
  if (post.appendix.length !== preAnswer.size || post.appendix.some((q) => !preAnswer.has(q.code))) {
    throw new ReportCheckError("The pre- and post-program assessments do not use the same questions.");
  }
  return {
    ...post,
    hasPre: true,
    sections: post.sections.map((s) => ({
      ...s,
      domains: s.domains.map((d) => {
        const p = preDomain.get(d.id)!;
        return { ...d, pre: { displayScore: p.displayScore, range: p.range } };
      }),
    })),
    appendix: post.appendix.map((q) => ({ ...q, preAnswer: preAnswer.get(q.code)! })),
  };
}
