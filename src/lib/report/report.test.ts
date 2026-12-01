// Tests for the designed report: chart geometry, template coverage, and that
// every narrative in the designed report still matches its score range.
// Run with: npm test

import assert from "node:assert/strict";
import path from "node:path";
import { describe, test } from "node:test";

import * as fontkit from "fontkit";

import questionFile from "../../../content/questions-current.json" with { type: "json" };
import narrativeFile from "../../../content/narratives-v17.json" with { type: "json" };
import mikeFixture from "../../../content/fixtures/mike-evolve-pre-2026-11-18.json" with { type: "json" };

import { buildReport, buildSubmission, pairReports, visibleContent, type Content } from "../assessments/build.ts";
import { slug } from "../content/migration.ts";
import { narrativeFor, rangeForFraction, type Answer, type Domain, type NarrativeLibrary, type Question } from "../scoring/index.ts";
import { APPENDIX, layoutAppendix, rowHeight, tableHeight } from "./appendix.ts";
import { wrap } from "./wrap.ts";
import { barPosition, radarGeometry, ringArc, scoreLabel } from "./charts.ts";
import { designReport, type ReportInput } from "./designed.ts";
import { checkTemplate, POST_PROGRAM_TEMPLATE, PRE_PROGRAM_TEMPLATE, TemplateError, templateFor, type ReportTemplate } from "./template.ts";

const fileQuestions = questionFile.questions as Question[];
const fileDomains = narrativeFile.domains as Domain[];
const library = narrativeFile.narratives as NarrativeLibrary;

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

function reportFor(answers: Answer[], content = contentRows()): ReportInput {
  const s = buildSubmission(content, answers);
  const visible = visibleContent(content, s.scores)!;
  return {
    ...buildReport(visible, s.answers, s.scores),
    clientName: "Avery Fairbrook",
    kind: "pre",
    completedAt: "2026-11-30T12:00:00Z",
    complete: true,
    libraryVersion: "Pinnacle Leadership Frameworks v17.0",
  };
}

function randomAnswers(seed: number): Answer[] {
  let x = seed;
  return fileQuestions.map((q) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return { question: q.id, answer: 1 + (x % 5) };
  });
}

const allDomains = fileDomains.map((d) => ({ id: d.id, section: slug(d.section) }));

describe("chart geometry", () => {
  test("position bar: 0 at the start, 100 at the end, 37.5 in proportion", () => {
    assert.equal(barPosition(0, 10, 200), 10);
    assert.equal(barPosition(100, 10, 200), 210);
    assert.equal(barPosition(37.5, 10, 200), 85);
    assert.throws(() => barPosition(100.1, 0, 100), RangeError);
    assert.throws(() => barPosition(-1, 0, 100), RangeError);
  });

  test("radar: first axis points straight up, others clockwise; 0 at centre, 100 at the end", () => {
    const g = radarGeometry([100, 0, 50, 100], { x: 100, y: 100 }, 80);
    assert.deepEqual(g.points[0], { x: 100, y: 20 });
    assert.deepEqual(g.points[1], { x: 100, y: 100 });
    assert.deepEqual(g.points[2], { x: 100, y: 140 }); // straight down, half way
    assert.deepEqual(g.points[3], { x: 20, y: 100 }); // left
    assert.deepEqual(g.axes[1].end, { x: 180, y: 100 });
    assert.equal(g.axes[0].anchor, "middle");
    assert.equal(g.axes[1].anchor, "start");
    assert.equal(g.axes[3].anchor, "end");
    assert.equal(g.polygon, "100,20 100,100 100,140 20,100");
  });

  test("radar needs at least three axes and scores within 0 to 100", () => {
    assert.throws(() => radarGeometry([50, 50], { x: 0, y: 0 }, 10), RangeError);
    assert.throws(() => radarGeometry([50, 50, 101], { x: 0, y: 0 }, 10), RangeError);
  });

  test("ring gauge: nothing at 0, quarter to the right, half to the bottom, full circle at 100", () => {
    const c = { x: 50, y: 50 };
    assert.equal(ringArc(0, c, 40), "");
    assert.equal(ringArc(25, c, 40), "M 50 10 A 40 40 0 0 1 90 50");
    assert.equal(ringArc(50, c, 40), "M 50 10 A 40 40 0 0 1 50 90");
    assert.equal(ringArc(75, c, 40), "M 50 10 A 40 40 0 1 1 10 50");
    assert.equal(ringArc(100, c, 40), "M 50 10 A 40 40 0 1 1 50 90 A 40 40 0 1 1 50 10");
  });

  test("score labels show a decimal only when there is one", () => {
    assert.equal(scoreLabel(50), "50%");
    assert.equal(scoreLabel(37.5), "37.5%");
    assert.equal(scoreLabel(6.3), "6.3%");
    assert.equal(scoreLabel(0), "0%");
  });
});

describe("pre-program template", () => {
  test("covers every section and domain: intros, descriptions, pole texts, radar order", () => {
    checkTemplate(PRE_PROGRAM_TEMPLATE, allDomains);
  });

  test("a missing description, pole text or radar domain is refused", () => {
    const copy = () => structuredClone(PRE_PROGRAM_TEMPLATE) as ReportTemplate;
    const a = copy();
    a.domains["self-esteem"] = {};
    assert.throws(() => checkTemplate(a, allDomains), TemplateError);
    const b = copy();
    b.domains["neuroticism"].high = "  ";
    assert.throws(() => checkTemplate(b, allDomains), TemplateError);
    const c = copy();
    c.sections["outer-leadership"].radarOrder = c.sections["outer-leadership"].radarOrder!.slice(1);
    assert.throws(() => checkTemplate(c, allDomains), TemplateError);
    const d = copy();
    d.summary.paragraphs.push({ list: [""] });
    assert.throws(() => checkTemplate(d, allDomains), TemplateError);
    const e = copy();
    const order = e.sections["psychological-health"].pageOrder!;
    order[1] = order[0]; // one domain twice, another missing
    assert.throws(() => checkTemplate(e, allDomains), TemplateError);
  });

  test("follows the house terms: no 'retreat', 'ceremony', 'assisted' or 'percentile'", () => {
    // The "sources" notes name the old terms on purpose, so they are left out.
    const text = JSON.stringify(PRE_PROGRAM_TEMPLATE, (key, value) => (key === "sources" ? undefined : value)).toLowerCase();
    for (const banned of ["retreat", "ceremon", "assisted", "percentile", "breakthrough thinking", "ego mastery"]) {
      assert.ok(!text.includes(banned), `template contains "${banned}"`);
    }
  });
});

describe("designed report", () => {
  test("Mike's Evolve answers: four sections in order, with the right chart styles", () => {
    const r = designReport(reportFor(mikeFixture.answers as Answer[]), PRE_PROGRAM_TEMPLATE);
    assert.deepEqual(
      r.sections.map((s) => [s.id, s.style, s.domains.length]),
      [
        ["outer-leadership", "radar-and-bars", 6],
        ["inner-leadership", "two-ended-bars", 5],
        ["attachment", "ring", 1],
        ["psychological-health", "radar-and-bars", 5],
      ],
    );
    assert.deepEqual(
      r.sections[0].radar!.map((a) => a.name),
      ["Purposeful Impact", "Enduring Resilience", "Creative Problem Solving", "Execution Excellence", "Self-Mastery", "Bold Entrepreneurialism"],
    );
    assert.equal(r.appendix.length, fileQuestions.length);
  });

  test("follows the 18 Nov 2026 report's page, description and radar orders, and keeps the reversed domains marked", () => {
    const r = designReport(reportFor(mikeFixture.answers as Answer[]), PRE_PROGRAM_TEMPLATE);
    const psych = r.sections[3];
    assert.deepEqual(
      r.sections[0].domains.map((d) => d.id),
      ["purposeful-impact", "enduring-resilience", "creative-problem-solving", "execution-excellence", "self-mastery", "bold-entrepreneurialism"],
    );
    assert.deepEqual(
      psych.domains.map((d) => d.id),
      ["depression-burnout", "anxiety-stress", "well-being", "coping-support", "self-esteem"],
    );
    assert.deepEqual(
      psych.descriptions.map((d) => d.id),
      ["depression-burnout", "anxiety-stress", "well-being", "coping-support", "self-esteem"],
    );
    assert.deepEqual(
      psych.domains.filter((d) => d.reversed).map((d) => d.id),
      ["depression-burnout", "anxiety-stress"],
    );
    assert.deepEqual(
      psych.radar!.filter((a) => a.reversed).map((a) => a.name),
      psych.radar!.filter((a) => /Depression|Anxiety/.test(a.name)).map((a) => a.name),
    );
    // Every domain still appears exactly once in each order.
    for (const s of r.sections) {
      assert.equal(new Set(s.domains.map((d) => d.id)).size, s.domains.length);
      assert.deepEqual([...s.descriptions].map((d) => d.id).sort(), [...s.domains].map((d) => d.id).sort());
    }
  });

  test("radar scores are the same scores the domain pages show", () => {
    const r = designReport(reportFor(randomAnswers(7)), PRE_PROGRAM_TEMPLATE);
    for (const s of r.sections.filter((x) => x.radar)) {
      for (const axis of s.radar!) {
        assert.equal(axis.score, s.domains.find((d) => d.name === axis.name)!.displayScore);
      }
    }
  });

  test("every narrative in the designed report matches its score range (200 answer sets)", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const answers = randomAnswers(seed);
      const r = designReport(reportFor(answers), PRE_PROGRAM_TEMPLATE);
      const answerOf = new Map(answers.map((a) => [a.question, a.answer]));
      for (const s of r.sections) {
        for (const d of s.domains) {
          const values = fileQuestions.filter((q) => q.domain === d.id).map((q) => answerOf.get(q.id)!);
          const sum = values.reduce((a, b) => a + b, 0);
          // (average - 1) / 4 * 100 = 25 * (sum - n) / n, as an exact fraction.
          const range = rangeForFraction({ numerator: 25 * (sum - values.length), denominator: values.length });
          assert.equal(d.range, range, `${d.id}, seed ${seed}`);
          assert.equal(d.narrative, narrativeFor(library, d.id, range), `${d.id}, seed ${seed}`);
        }
      }
    }
  });

  test("a coach's report holds only the sections opened to them", () => {
    const content = contentRows();
    const s = buildSubmission(content, randomAnswers(3));
    const attachmentOnly = s.scores.filter((x) => x.domain_id === "attachment");
    const visible = visibleContent(content, attachmentOnly)!;
    const input: ReportInput = {
      ...buildReport(visible, s.answers.filter((a) => a.question_id.startsWith("uuid-") && visible.questions.some((q) => q.id === a.question_id)), attachmentOnly),
      clientName: "Avery Fairbrook",
      kind: "pre",
      completedAt: "2026-11-30T12:00:00Z",
      complete: false,
      libraryVersion: "x",
    };
    const r = designReport(input, PRE_PROGRAM_TEMPLATE);
    assert.deepEqual(r.sections.map((x) => x.id), ["attachment"]);
    assert.equal(r.complete, false);
  });

  test("each report kind needs its own template, and a post-program report needs its pairing", () => {
    const post = reportFor(randomAnswers(1));
    assert.throws(() => designReport({ ...post, kind: "post", paired: pairReports(post, null) }, PRE_PROGRAM_TEMPLATE));
    assert.throws(() => designReport(post, POST_PROGRAM_TEMPLATE));
    assert.throws(() => designReport({ ...post, kind: "post" }, POST_PROGRAM_TEMPLATE));
    assert.equal(templateFor("pre"), PRE_PROGRAM_TEMPLATE);
    assert.equal(templateFor("post"), POST_PROGRAM_TEMPLATE);
  });
});

/** A post-program report from two answer sets, designed with the post-program template. */
function postReport(preAnswers: Answer[] | null, postAnswers: Answer[]) {
  const post = reportFor(postAnswers);
  const pre = preAnswers ? reportFor(preAnswers) : null;
  return designReport({ ...post, kind: "post", paired: pairReports(post, pre) }, POST_PROGRAM_TEMPLATE);
}

describe("post-program template", () => {
  test("covers every section and domain, like the pre-program one", () => {
    checkTemplate(POST_PROGRAM_TEMPLATE, allDomains);
  });

  test("follows the house terms: no 'retreat', 'ceremony', 'assisted' or 'percentile'", () => {
    const text = JSON.stringify(POST_PROGRAM_TEMPLATE, (key, value) => (key === "sources" ? undefined : value)).toLowerCase();
    for (const banned of ["retreat", "ceremon", "assisted", "percentile", "breakthrough thinking", "ego mastery", "organization"]) {
      assert.ok(!text.includes(banned), `template contains "${banned}"`);
    }
  });

  test("keeps the pre-program report's section texts, so the two read alike", () => {
    assert.deepEqual(POST_PROGRAM_TEMPLATE.sections, PRE_PROGRAM_TEMPLATE.sections);
    assert.deepEqual(POST_PROGRAM_TEMPLATE.domains, PRE_PROGRAM_TEMPLATE.domains);
    assert.equal(POST_PROGRAM_TEMPLATE.narrativePrefix, "Post-program score: ");
  });
});

describe("post-program report", () => {
  test("every narrative matches the post-program score range, never the pre-program one (200 answer pairs)", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = postReport(randomAnswers(seed * 7 + 3), randomAnswers(seed));
      assert.equal(r.kind, "post");
      assert.equal(r.comparison, true);
      assert.equal(r.narrativePrefix, "Post-program score: ");
      for (const section of r.sections) {
        for (const d of section.domains) {
          assert.equal(d.narrative, library[d.id][d.range - 1], `${d.id}: narrative is not the post-program one`);
          assert.ok(d.pre, `${d.id}: pre-program score missing`);
        }
      }
    }
  });

  test("shows both scores side by side: on the bars, the radars and the appendix", () => {
    const low = fileQuestions.map((q) => ({ question: q.id, answer: 1 }));
    const high = fileQuestions.map((q) => ({ question: q.id, answer: 5 }));
    const r = postReport(low, high);
    for (const section of r.sections) {
      for (const d of section.domains) {
        assert.equal(d.displayScore, 100);
        assert.deepEqual(d.pre, { displayScore: 0, range: 1 });
      }
      for (const point of section.radar ?? []) {
        assert.equal(point.score, 100);
        assert.equal(point.preScore, 0);
      }
    }
    assert.equal(r.appendix.length, fileQuestions.length);
    for (const item of r.appendix) {
      assert.equal(item.answer, 5);
      assert.equal(item.preAnswer, 1);
    }
  });

  test("with no pre-program assessment it shows the post-program scores alone", () => {
    const r = postReport(null, randomAnswers(5));
    assert.equal(r.comparison, false);
    for (const section of r.sections) for (const d of section.domains) assert.equal(d.pre ?? null, null);
    for (const item of r.appendix) assert.equal(item.preAnswer ?? null, null);
  });
});

describe("appendix layout", () => {
  // The same measurements the PDF uses: Geist Medium 7.44 pt, without kerning.
  const medium = fontkit.openSync(path.join(process.cwd(), "src/lib/report/assets/Geist-Medium.ttf")) as fontkit.Font;
  const metrics = {
    width: (text: string) => (medium.layout(text, { kern: false } as unknown as string[]).advanceWidth / medium.unitsPerEm) * APPENDIX.size,
  };
  const mikeAppendix = () => designReport(reportFor(mikeFixture.answers as Answer[]), PRE_PROGRAM_TEMPLATE).appendix;

  test("Mike's answers fall on pages as in his report of 18 Nov 2026", () => {
    const pages = layoutAppendix(mikeAppendix(), metrics);
    assert.deepEqual(
      pages.map((p) => p.map((t) => [t.section, t.rows.length, t.pad])),
      [
        [["Outer Leadership", 30, APPENDIX.tightPad]],
        [
          ["Inner Leadership", 10, APPENDIX.pad],
          ["Attachment", 10, APPENDIX.pad],
        ],
        [["Psychological Health", 20, APPENDIX.pad]],
      ],
    );
    // The 20 questions that take two lines there, and nothing else.
    const twoLine = pages.flat().flatMap((t) => t.rows).flatMap((r, i) => (r.question.length > 1 ? [i + 1] : []));
    assert.deepEqual(twoLine, [1, 4, 5, 7, 8, 9, 10, 14, 15, 21, 22, 23, 24, 25, 26, 29, 30, 56, 57, 58]);
    // Attachment's only domain shares the section's name, so its domain column is empty.
    assert.ok(pages[1][1].rows.every((r) => r.domain.length === 0));
  });

  test("every answer appears once, in question order, and every table ends above the page number", () => {
    for (const seed of [1, 2, 3]) {
      const items = designReport(reportFor(randomAnswers(seed)), PRE_PROGRAM_TEMPLATE).appendix;
      const pages = layoutAppendix(items, metrics);
      assert.deepEqual(pages.flat().flatMap((t) => t.rows.map((r) => r.answer)), items.map((i) => i.answer));
      for (const t of pages.flat()) assert.ok(t.top + tableHeight(t.rows, t.pad) <= APPENDIX.bottom);
    }
  });

  test("post-program: the pre-program answer column narrows the domain column, as in the post-program example", () => {
    const items = mikeAppendix().map((item, i) => ({ ...item, preAnswer: 1 + (i % 5) }));
    const pages = layoutAppendix(items, metrics, true);
    // The same three pages, with each pre-program answer beside its post-program one.
    assert.deepEqual(
      pages.map((p) => p.map((t) => t.section)),
      [["Outer Leadership"], ["Inner Leadership", "Attachment"], ["Psychological Health"]],
    );
    const rows = pages.flat().flatMap((t) => t.rows);
    assert.deepEqual(rows.map((r) => r.preAnswer), items.map((i) => i.preAnswer));
    // "Bold Entrepreneurialism" no longer fits on one line there; it does without the column.
    const bold = (all: typeof rows) => all.find((r) => r.domain.join(" ") === "Bold Entrepreneurialism")!;
    assert.equal(bold(rows).domain.length, 2);
    assert.equal(bold(layoutAppendix(items, metrics).flat().flatMap((t) => t.rows)).domain.length, 1);
    for (const t of pages.flat()) assert.ok(t.top + tableHeight(t.rows, t.pad) <= APPENDIX.bottom);
  });

  test("a section too long for one page carries on on the next page under the same heading", () => {
    const long = Array.from({ length: 90 }, (_, i) => ({ code: `x${i}`, section: "Outer Leadership", domain: "Self-Mastery", text: "A short statement.", answer: 3 }));
    const pages = layoutAppendix(long, metrics);
    assert.ok(pages.length >= 2);
    assert.ok(pages.every((p) => p.length === 1 && p[0].section === "Outer Leadership"));
    assert.equal(pages.flat().reduce((n, t) => n + t.rows.length, 0), 90);
    for (const t of pages.flat()) assert.ok(t.top + tableHeight(t.rows, t.pad) <= APPENDIX.bottom);
    assert.equal(rowHeight(pages[0][0].rows[0], true, APPENDIX.pad), 2 * APPENDIX.pad + APPENDIX.line);
  });
});

describe("line wrapping", () => {
  // Each character is 1 pt wide, so widths are easy to reason about.
  const metrics = { width: (t: string) => t.length };
  const text = "struggle with consistency or follow-through";

  test("breaks between words only by default (the appendix)", () => {
    assert.deepEqual(wrap(text, 36, metrics), ["struggle with consistency or", "follow-through"]);
  });

  test("can also break after a hyphen or dash, as the browser that made the 18 Nov 2026 report did", () => {
    assert.deepEqual(wrap(text, 36, metrics, false, { breakAfterDashes: true }), ["struggle with consistency or follow-", "through"]);
    assert.deepEqual(wrap("calm—but distant", 6, metrics, false, { breakAfterDashes: true }), ["calm—", "but", "distant"]);
    // The pieces of a word go back together without a space.
    assert.deepEqual(wrap(text, 100, metrics, false, { breakAfterDashes: true }), [text]);
  });
});
