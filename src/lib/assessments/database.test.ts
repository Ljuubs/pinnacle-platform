// Database tests for clients, assessments, answers and scores. Run with:
//   PINNACLE_TEST_DATABASE_URL=postgres://... npm test
// Skipped when that is not set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import mikeFixture from "../../../content/fixtures/mike-evolve-pre-2026-11-18.json" with { type: "json" };
import type { Answer } from "../scoring/index.ts";
import { applyAllMigrations, psql, psqlJson, skipDatabase } from "../testing/database.ts";
import { buildReport, buildSubmission, type AnswerRow, type Content, type DomainScoreRow, type Submission } from "./build.ts";

const mikeAnswers = mikeFixture.answers as Answer[];

/** SQL text value, quotes doubled. */
const q = (value: string) => `'${value.replace(/'/g, "''")}'`;

function loadContent(): Content {
  return {
    sections: psqlJson("select json_agg(row_to_json(s)) from (select id, name, position from public.sections) s"),
    domains: psqlJson("select json_agg(row_to_json(d)) from (select id, name, section_id, position, high_score_is_healthy from public.domains) d"),
    questions: psqlJson(`select json_agg(row_to_json(x)) from (
      select q.id, q.code, q.domain_id, q.position, q.text, q.reverse_scored
      from public.questions q join public.question_sets s on s.id = q.question_set_id
      where s.name = 'Summit assessment' and s.version = 1) x`),
    narratives: psqlJson(`select json_agg(row_to_json(x)) from (
      select n.domain_id, n.score_range, n.body from public.narratives n
      join public.narrative_libraries l on l.id = n.library_id
      where l.name = 'Pinnacle Leadership Frameworks' and l.version = '17.0') x`),
  };
}

/** A new, unsubmitted pre-program assessment for the first fake client. */
function newAssignment(): string {
  return psql(`insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind)
    select c.id, c.id, s.id, 'pre' from public.clients c, public.question_sets s
    where s.version = 1 order by c.created_at, c.id limit 1 returning id`).split("\n")[0];
}

function submit(id: string, submission: Submission, role?: string): string {
  const call = `select public.submit_assessment(${q(id)}, ${q(JSON.stringify(submission.answers))}::jsonb, ${q(JSON.stringify(submission.scores))}::jsonb)`;
  return psql(role ? `set role ${role}; ${call}` : call);
}

const count = (sql: string) => Number(psql(sql));

describe("clients and assessments in the database", { skip: skipDatabase }, () => {
  let content: Content;
  before(() => {
    applyAllMigrations();
    content = loadContent();
  });

  test("three fake clients, each with one pre-program assessment not yet taken", () => {
    assert.equal(count("select count(*) from public.clients where is_fake"), 3);
    assert.equal(count("select count(*) from public.assignments where kind = 'pre' and completed_at is null"), 3);
    assert.equal(count("select count(*) from public.assignments where subject_client_id <> respondent_client_id"), 0);
  });

  test("the database refuses a real (not fake) client", () => {
    assert.throws(() => psql("insert into public.clients (display_name, is_fake) values ('Real Person', false)"), /check/);
  });

  test("submitting saves 70 answers and 17 scores and marks the assessment complete", () => {
    const id = newAssignment();
    submit(id, buildSubmission(content, mikeAnswers), "service_role");
    assert.equal(count(`select count(*) from public.answers where assignment_id = ${q(id)}`), 70);
    assert.equal(count(`select count(*) from public.domain_scores where assignment_id = ${q(id)} and formula_version = 'rescaled-v1'`), 17);
    assert.equal(psql(`select completed_at is not null from public.assignments where id = ${q(id)}`), "t");
  });

  test("the report built from what the database stored passes every check", () => {
    const id = newAssignment();
    submit(id, buildSubmission(content, mikeAnswers));
    const answers = psqlJson<AnswerRow[]>(`select json_agg(json_build_object('question_id', question_id, 'answer', answer)) from public.answers where assignment_id = ${q(id)}`);
    const scores = psqlJson<DomainScoreRow[]>(`select json_agg(row_to_json(s)) from (select domain_id, formula_version, question_count, raw_sum, display_score, score_range from public.domain_scores where assignment_id = ${q(id)}) s`);
    const report = buildReport(content, answers, scores);
    assert.equal(report.sections.flatMap((s) => s.domains).length, 17);
  });

  test("an assessment cannot be submitted twice", () => {
    const id = newAssignment();
    const submission = buildSubmission(content, mikeAnswers);
    submit(id, submission);
    assert.throws(() => submit(id, submission), /already been submitted/);
  });

  test("a half-finished submission is refused and nothing is saved", () => {
    const id = newAssignment();
    const submission = buildSubmission(content, mikeAnswers);
    submission.answers.pop();
    assert.throws(() => submit(id, submission), /Every question must be answered/);
    assert.equal(count(`select count(*) from public.answers where assignment_id = ${q(id)}`), 0);
    assert.equal(psql(`select completed_at is null from public.assignments where id = ${q(id)}`), "t");
  });

  test("scores that do not match the answers are refused", () => {
    const id = newAssignment();
    const submission = buildSubmission(content, mikeAnswers);
    submission.scores[0].raw_sum += 1;
    assert.throws(() => submit(id, submission), /do not match/);
    const missing = buildSubmission(content, mikeAnswers);
    missing.scores.pop();
    assert.throws(() => submit(id, missing), /do not match/);
    assert.equal(count(`select count(*) from public.domain_scores where assignment_id = ${q(id)}`), 0);
  });

  test("an answer outside 1 to 5 is refused", () => {
    const id = newAssignment();
    const submission = buildSubmission(content, mikeAnswers);
    submission.answers[0].answer = 6;
    assert.throws(() => submit(id, submission), /check/);
  });

  test("an answer to a question from another question set is refused", () => {
    psql(`insert into public.question_sets (name, version) values ('Summit assessment', 2);
      insert into public.questions (question_set_id, code, domain_id, position, text)
      select id, 'q01', 'openness', 1, 'A version 2 question' from public.question_sets where version = 2;`);
    const id = newAssignment();
    const submission = buildSubmission(content, mikeAnswers);
    submission.answers[0].question_id = psql("select q.id from public.questions q join public.question_sets s on s.id = q.question_set_id where s.version = 2");
    assert.throws(() => submit(id, submission), /not part of this assessment/);
  });

  test("once submitted, answers, scores and the assessment itself are kept as they are", () => {
    const id = newAssignment();
    submit(id, buildSubmission(content, mikeAnswers));
    assert.throws(() => psql(`update public.answers set answer = 1 where assignment_id = ${q(id)}`), /submitted/);
    assert.throws(() => psql(`delete from public.answers where assignment_id = ${q(id)}`), /submitted/);
    assert.throws(() => psql(`update public.domain_scores set score_range = 1 where assignment_id = ${q(id)}`), /cannot be changed/);
    assert.throws(() => psql(`delete from public.domain_scores where assignment_id = ${q(id)}`), /cannot be changed/);
    assert.throws(() => psql(`update public.assignments set completed_at = null where id = ${q(id)}`), /cannot be changed/);
    assert.throws(() => psql(`delete from public.assignments where id = ${q(id)}`), /cannot be deleted/);
  });

  test("the public roles can read nothing and submit nothing", () => {
    for (const role of ["anon", "authenticated"]) {
      for (const table of ["clients", "assignments", "answers", "domain_scores", "narratives", "questions"]) {
        assert.throws(() => psql(`set role ${role}; select count(*) from public.${table}`), /permission denied/, `${role} ${table}`);
      }
      const id = newAssignment();
      assert.throws(() => submit(id, buildSubmission(content, mikeAnswers), role), /permission denied/, role);
    }
  });

  test("the server role can read and start assessments, but writes answers and scores only by submitting", () => {
    assert.equal(count("set role service_role; select count(*) from public.narratives"), 85);
    assert.ok(count("set role service_role; select count(*) from public.answers") > 0);
    const id = newAssignment();
    const answer = `insert into public.answers (assignment_id, question_id, answer) select ${q(id)}, id, 3 from public.questions limit 1`;
    assert.throws(() => psql(`set role service_role; ${answer}`), /permission denied/);
    assert.throws(() => psql(`set role service_role; delete from public.clients`), /permission denied/);
    assert.throws(() => psql(`set role service_role; update public.assignments set kind = 'post'`), /permission denied/);
    assert.throws(() => psql(`set role service_role; insert into public.narratives select library_id, domain_id, score_range, 'x' from public.narratives limit 1`), /permission denied/);
  });
});
