// Tests for turning database rows into scores and reports. Run with: npm test

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import questionFile from "../../../content/questions-current.json" with { type: "json" };
import narrativeFile from "../../../content/narratives-v17.json" with { type: "json" };
import mikeFixture from "../../../content/fixtures/mike-evolve-pre-2026-11-18.json" with { type: "json" };

import {
  AnswerError,
  narrativeFor,
  rangeForFraction,
  scoreAssessment,
  type Answer,
  type Domain,
  type NarrativeLibrary,
  type Question,
} from "../scoring/index.ts";
import { slug } from "../content/migration.ts";
import {
  answersFromForm,
  buildReport,
  buildSubmission,
  describeRange,
  pairReports,
  ReportCheckError,
  toEngineContent,
  visibleContent,
  type AnswerRow,
  type Content,
  type DomainScoreRow,
} from "./build.ts";

const fileQuestions = questionFile.questions as Question[];
const fileDomains = narrativeFile.domains as Domain[];
const library = narrativeFile.narratives as NarrativeLibrary;
const mikeAnswers = mikeFixture.answers as Answer[];

/** The content as the database holds it, built from the content files (as the migration does). */
function contentRows(): Content {
  const sectionNames: string[] = [];
  for (const d of fileDomains) if (!sectionNames.includes(d.section)) sectionNames.push(d.section);
  return {
    sections: sectionNames.map((name, i) => ({ id: slug(name), name, position: i + 1 })),
    domains: fileDomains.map((d, i) => ({
      id: d.id,
      name: d.name,
      section_id: slug(d.section),
      position: i + 1,
      high_score_is_healthy: d.high_score_is_healthy,
    })),
    questions: fileQuestions.map((q, i) => ({
      id: `uuid-${q.id}`,
      code: q.id,
      domain_id: q.domain,
      position: i + 1,
      text: q.text,
      reverse_scored: q.reverse_scored,
    })),
    narratives: fileDomains.flatMap((d) => library[d.id].map((body, i) => ({ domain_id: d.id, score_range: i + 1, body }))),
  };
}

/** Saves a submission the way the database would, and hands back its rows. */
function storedRows(content: Content, answers: Answer[]): { answers: AnswerRow[]; scores: DomainScoreRow[] } {
  const s = buildSubmission(content, answers);
  return { answers: s.answers, scores: s.scores.map((x) => ({ ...x })) };
}

/** A repeatable pseudo-random answer set, so failures can be reproduced. */
function randomAnswers(seed: number): Answer[] {
  let x = seed;
  return fileQuestions.map((q) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return { question: q.id, answer: 1 + (x % 5) };
  });
}

describe("database rows to scoring engine", () => {
  test("questions come out exactly as in the content file", () => {
    assert.deepEqual(toEngineContent(contentRows()).questions, fileQuestions);
  });

  test("domains come out in report order with their sections", () => {
    assert.deepEqual(toEngineContent(contentRows()).domains, fileDomains);
  });

  test("a domain missing one of its five narratives is refused", () => {
    const content = contentRows();
    content.narratives = content.narratives.filter((n) => !(n.domain_id === "openness" && n.score_range === 3));
    assert.throws(() => toEngineContent(content), /openness/);
  });
});

describe("submitting answers", () => {
  test("Mike's answers give the same scores as the scoring engine", () => {
    const content = contentRows();
    const submission = buildSubmission(content, mikeAnswers);
    const expected = scoreAssessment({ domains: fileDomains, questions: fileQuestions, narratives: library, answers: mikeAnswers });
    assert.equal(submission.scores.length, 17);
    for (const r of expected) {
      const s = submission.scores.find((x) => x.domain_id === r.domain)!;
      assert.equal(s.raw_sum, r.rawSum, r.domain);
      assert.equal(s.score_range, r.range, r.domain);
      assert.equal(s.display_score, r.displayScore, r.domain);
      assert.equal(s.formula_version, "rescaled-v1");
    }
  });

  test("a submission needs no narratives, so a client (who cannot read them) can submit", () => {
    const withoutNarratives: Partial<Content> = contentRows();
    delete withoutNarratives.narratives;
    assert.deepEqual(buildSubmission(withoutNarratives as Omit<Content, "narratives">, mikeAnswers), buildSubmission(contentRows(), mikeAnswers));
  });

  test("answers are saved against the database question ids", () => {
    const submission = buildSubmission(contentRows(), mikeAnswers);
    assert.equal(submission.answers.length, 70);
    assert.deepEqual(submission.answers[0], { question_id: "uuid-q01", answer: mikeAnswers[0].answer });
  });

  test("the form reader passes through good answers", () => {
    const form = new Map(fileQuestions.map((q) => [q.id, "3"]));
    const answers = answersFromForm(contentRows().questions, form);
    assert.ok(answers.every((a) => a.answer === 3));
  });

  for (const [label, value] of [
    ["a missing answer", undefined],
    ["a 6", "6"],
    ["a 0", "0"],
    ["a half point", "3.5"],
    ["text", "agree"],
  ] as const) {
    test(`${label} is refused`, () => {
      const content = contentRows();
      const form = new Map<string, string>(fileQuestions.map((q) => [q.id, "3"]));
      if (value === undefined) form.delete("q10");
      else form.set("q10", value);
      assert.throws(() => buildSubmission(content, answersFromForm(content.questions, form)), AnswerError);
    });
  }
});

describe("the plain report", () => {
  test("every narrative matches its score range, across 500 random answer sets", () => {
    const content = contentRows();
    const engine = toEngineContent(content);
    for (let seed = 1; seed <= 500; seed++) {
      const answers = randomAnswers(seed);
      const rows = storedRows(content, answers);
      const report = buildReport(content, rows.answers, rows.scores);
      for (const section of report.sections) {
        for (const d of section.domains) {
          const n = engine.questions.filter((q) => q.domain === d.id).length;
          const sum = answers.filter((a) => engine.questions.find((q) => q.id === a.question)!.domain === d.id)
            .reduce((t, a) => t + a.answer, 0);
          const range = rangeForFraction({ numerator: 25 * (sum - n), denominator: n });
          assert.equal(d.range, range, `seed ${seed}, ${d.id}`);
          assert.equal(d.narrative, narrativeFor(library, d.id, range), `seed ${seed}, ${d.id}`);
        }
      }
    }
  });

  test("Mike's report: 4 sections, 17 domains, every answer in the appendix", () => {
    const content = contentRows();
    const rows = storedRows(content, mikeAnswers);
    const report = buildReport(content, rows.answers, rows.scores);
    assert.deepEqual(report.sections.map((s) => s.name), ["Outer Leadership", "Inner Leadership", "Attachment", "Psychological Health"]);
    assert.equal(report.sections.flatMap((s) => s.domains).length, 17);
    assert.equal(report.appendix.length, 70);
    assert.deepEqual(report.appendix.map((a) => a.answer), mikeAnswers.map((a) => a.answer));
  });

  test("a stored score range that disagrees with the answers is refused", () => {
    const content = contentRows();
    const rows = storedRows(content, mikeAnswers);
    rows.scores[0].score_range = rows.scores[0].score_range === 1 ? 2 : 1;
    assert.throws(() => buildReport(content, rows.answers, rows.scores), ReportCheckError);
  });

  test("a stored score that disagrees with the answers is refused", () => {
    const content = contentRows();
    const rows = storedRows(content, mikeAnswers);
    rows.scores[3].display_score = Number(rows.scores[3].display_score) + 0.1;
    assert.throws(() => buildReport(content, rows.answers, rows.scores), ReportCheckError);
  });

  test("a missing stored score is refused", () => {
    const content = contentRows();
    const rows = storedRows(content, mikeAnswers);
    rows.scores.pop();
    assert.throws(() => buildReport(content, rows.answers, rows.scores), ReportCheckError);
  });

  test("display scores read back as text from the database still match", () => {
    const content = contentRows();
    const rows = storedRows(content, mikeAnswers);
    const asText = rows.scores.map((s) => ({ ...s, display_score: Number(s.display_score).toFixed(1) }));
    assert.doesNotThrow(() => buildReport(content, rows.answers, asText));
  });

  test("score ranges are described in words", () => {
    assert.equal(describeRange(1), "20 or below");
    assert.equal(describeRange(5), "above 80");
  });
});

describe("reports limited to the sections a viewer may see", () => {
  /** The rows a coach gets back when only these sections are open to them. */
  function rowsFor(content: Content, sectionIds: string[]) {
    const rows = storedRows(content, mikeAnswers);
    const inSection = new Map(content.domains.map((d) => [d.id, sectionIds.includes(d.section_id)]));
    const domainOf = new Map(content.questions.map((q) => [q.id, q.domain_id]));
    return {
      answers: rows.answers.filter((a) => inSection.get(domainOf.get(a.question_id)!)),
      scores: rows.scores.filter((s) => inSection.get(s.domain_id)),
    };
  }

  test("all four sections visible gives the whole report", () => {
    const content = contentRows();
    const rows = rowsFor(content, ["outer-leadership", "inner-leadership", "attachment", "psychological-health"]);
    const report = buildReport(visibleContent(content, rows.scores)!, rows.answers, rows.scores);
    assert.equal(report.sections.flatMap((s) => s.domains).length, 17);
    assert.equal(report.appendix.length, 70);
  });

  test("one open section shows only that section, its narratives matched to its scores, and its answers", () => {
    const content = contentRows();
    const rows = rowsFor(content, ["attachment"]);
    const visible = visibleContent(content, rows.scores)!;
    const report = buildReport(visible, rows.answers, rows.scores);
    assert.deepEqual(report.sections.map((s) => s.name), ["Attachment"]);
    const full = buildReport(content, storedRows(content, mikeAnswers).answers, storedRows(content, mikeAnswers).scores);
    const fullAttachment = full.sections.find((s) => s.name === "Attachment")!;
    assert.deepEqual(report.sections[0], fullAttachment);
    assert.ok(report.appendix.length > 0 && report.appendix.every((a) => a.section === "Attachment"));
  });

  test("no open sections means no report", () => {
    assert.equal(visibleContent(contentRows(), []), null);
  });

  test("a section with some of its scores missing is refused", () => {
    const content = contentRows();
    const rows = rowsFor(content, ["outer-leadership"]);
    rows.scores.pop();
    assert.throws(() => visibleContent(content, rows.scores), ReportCheckError);
  });
});

describe("the post-program report (pre and post together)", () => {
  const content = contentRows();
  const report = (answers: Answer[]) => {
    const rows = storedRows(content, answers);
    return buildReport(content, rows.answers, rows.scores);
  };

  test("every narrative matches the POST score range, never the pre one, across 300 random pairs", () => {
    let differing = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const pre = report(randomAnswers(seed));
      const post = report(randomAnswers(seed + 10_000));
      const paired = pairReports(post, pre);
      for (const s of paired.sections) {
        for (const d of s.domains) {
          assert.equal(d.narrative, narrativeFor(library, d.id, d.range));
          assert.ok(d.pre);
          if (d.pre.range !== d.range) {
            differing++;
            assert.notEqual(d.narrative, narrativeFor(library, d.id, d.pre.range));
          }
        }
      }
    }
    assert.ok(differing > 100, "the sweep should include many domains whose range changed");
  });

  test("Neuroticism (high = watch): the narrative follows the post score after a change of range", () => {
    // Evolve's own post-program example showed this domain's pre narrative by mistake.
    const pre = mikeAnswers.map((a) => ({ ...a }));
    const post = mikeAnswers.map((a) => ({ ...a }));
    const nq = fileQuestions.filter((q) => q.domain === "neuroticism").map((q) => q.id);
    assert.ok(nq.length > 0);
    for (const a of pre) if (nq.includes(a.question)) a.answer = 5;
    for (const a of post) if (nq.includes(a.question)) a.answer = 1;
    const paired = pairReports(report(post), report(pre));
    const n = paired.sections.flatMap((s) => s.domains).find((d) => d.id === "neuroticism")!;
    assert.equal(n.pre?.range, 5);
    assert.equal(n.range, 1);
    assert.equal(n.narrative, narrativeFor(library, "neuroticism", 1));
  });

  test("pre scores and answers sit beside the post ones, domain by domain and question by question", () => {
    const pre = report(randomAnswers(7));
    const post = report(randomAnswers(8));
    const paired = pairReports(post, pre);
    assert.equal(paired.hasPre, true);
    const preById = new Map(pre.sections.flatMap((s) => s.domains).map((d) => [d.id, d]));
    for (const d of paired.sections.flatMap((s) => s.domains)) {
      assert.equal(d.pre?.displayScore, preById.get(d.id)!.displayScore);
      assert.equal(d.pre?.range, preById.get(d.id)!.range);
    }
    const preAnswer = new Map(pre.appendix.map((q) => [q.code, q.answer]));
    for (const q of paired.appendix) assert.equal(q.preAnswer, preAnswer.get(q.code));
  });

  test("with no pre-program assessment, the post report stands alone", () => {
    const paired = pairReports(report(randomAnswers(3)), null);
    assert.equal(paired.hasPre, false);
    assert.ok(paired.sections.every((s) => s.domains.every((d) => d.pre === null)));
    assert.ok(paired.appendix.every((q) => q.preAnswer === null));
  });

  test("reports covering different domains are refused", () => {
    const pre = report(randomAnswers(1));
    const post = report(randomAnswers(2));
    const fewer = { ...pre, sections: pre.sections.slice(1) };
    assert.throws(() => pairReports(post, fewer), ReportCheckError);
  });

  test("reports scored with different formulas are refused", () => {
    const pre = report(randomAnswers(1));
    const post = report(randomAnswers(2));
    assert.throws(() => pairReports(post, { ...pre, formulaVersion: "evolve-legacy" }), ReportCheckError);
  });
});
