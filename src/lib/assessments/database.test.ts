// Database tests for clients, assessments, answers and scores. Run with:
//   PINNACLE_TEST_DATABASE_URL=postgres://... npm test
// Skipped when that is not set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import mikeFixture from "../../../content/fixtures/mike-evolve-pre-2026-11-18.json" with { type: "json" };
import type { Answer } from "../scoring/index.ts";
import { RESCALED_V1 } from "../scoring/formulas.ts";
import { displayToTenth, rangeForFraction } from "../scoring/ranges.ts";
import { applyAllMigrations, createLogin, psql, psqlAs, psqlJson, skipDatabase } from "../testing/database.ts";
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

const FIRST_CLIENT = "(select id from public.clients order by created_at, id limit 1)";

/** A new, unsubmitted pre-program assessment for the first fake client. */
function newAssignment(): string {
  return psql(`insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind)
    select c.id, c.id, s.id, 'pre' from public.clients c, public.question_sets s
    where s.version = 1 and c.id = ${FIRST_CLIENT} returning id`).split("\n")[0];
}

/** The first fake client's login, which answers every assessment in these tests. */
let clientLogin: string;

function submitCall(id: string, submission: Submission): string {
  return `select public.submit_assessment(${q(id)}, ${q(JSON.stringify(submission.answers))}::jsonb, ${q(JSON.stringify(submission.scores))}::jsonb)`;
}

/** Submits as the client who answers the assessment (or as a database role, to check it is refused). */
function submit(id: string, submission: Submission, role?: string): string {
  return role ? psql(`set role ${role}; ${submitCall(id, submission)}`) : psqlAs(clientLogin, submitCall(id, submission), "aal1");
}

const count = (sql: string) => Number(psql(sql));

describe("clients and assessments in the database", { skip: skipDatabase }, () => {
  let content: Content;
  before(() => {
    applyAllMigrations();
    content = loadContent();
    psql(`insert into public.account_invites (email, role, display_name, client_id)
      values ('avery@example.com', 'client', 'Avery Fairbrook (fake)', ${FIRST_CLIENT})`);
    clientLogin = createLogin("avery@example.com");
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
    submit(id, buildSubmission(content, mikeAnswers));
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

  test("signed-out visitors can read nothing and submit nothing", () => {
    for (const table of ["clients", "assignments", "answers", "domain_scores", "narratives", "questions", "app_users"]) {
      assert.throws(() => psql(`set role anon; select count(*) from public.${table}`), /permission denied/, table);
    }
    assert.throws(() => submit(newAssignment(), buildSubmission(content, mikeAnswers), "anon"), /permission denied/);
  });

  test("a login with no access level sees nothing and cannot submit", () => {
    const stranger = createLogin("stranger@example.com");
    for (const table of ["clients", "assignments", "answers", "domain_scores", "narratives", "questions", "app_users"]) {
      assert.equal(psqlAs(stranger, `select count(*) from public.${table}`), "0", table);
    }
    assert.throws(() => psqlAs(stranger, submitCall(newAssignment(), buildSubmission(content, mikeAnswers))), /No such assessment/);
  });

  test("the server's secret key can no longer read or write any table, or submit", () => {
    for (const table of ["clients", "assignments", "answers", "domain_scores", "narratives", "questions", "app_users", "account_invites"]) {
      assert.throws(() => psql(`set role service_role; select count(*) from public.${table}`), /permission denied/, table);
    }
    assert.throws(() => submit(newAssignment(), buildSubmission(content, mikeAnswers), "service_role"), /permission denied/);
  });

  test("answers and scores can be written only by submitting", () => {
    const id = newAssignment();
    const answer = `insert into public.answers (assignment_id, question_id, answer) select ${q(id)}, id, 3 from public.questions limit 1`;
    assert.throws(() => psqlAs(clientLogin, answer, "aal1"), /permission denied/);
    assert.throws(() => psqlAs(clientLogin, "delete from public.clients", "aal1"), /permission denied/);
    assert.throws(() => psqlAs(clientLogin, "update public.assignments set kind = 'post'", "aal1"), /permission denied/);
  });

  test("a score with the wrong score range or display value is refused, even if its sum is right", () => {
    for (const change of [
      (s: Submission) => (s.scores[0].score_range = (s.scores[0].score_range === 5 ? 4 : s.scores[0].score_range + 1) as 1),
      (s: Submission) => (s.scores[0].display_score = s.scores[0].display_score + 0.1),
      (s: Submission) => (s.scores[0].formula_version = "evolve-legacy"),
    ]) {
      const id = newAssignment();
      const submission = buildSubmission(content, mikeAnswers);
      change(submission);
      assert.throws(() => submit(id, submission), /do not match/);
      assert.equal(count(`select count(*) from public.domain_scores where assignment_id = ${q(id)}`), 0);
    }
  });

  test("the database's own score check agrees with the scoring engine for every possible total", () => {
    // Every domain has 2 to 6 questions; check every possible sum for each count.
    const rows = psqlJson<{ n: number; s: number; d: string; r: number }[]>(`select json_agg(json_build_object(
        'n', n, 's', s,
        'd', (((500 * (s - n) + n) / (2 * n))::numeric / 10)::text,
        'r', 1 + (case when 25 * (s - n) > 20 * n then 1 else 0 end) + (case when 25 * (s - n) > 40 * n then 1 else 0 end)
               + (case when 25 * (s - n) > 60 * n then 1 else 0 end) + (case when 25 * (s - n) > 80 * n then 1 else 0 end)))
      from generate_series(1, 10) n, generate_series(1, 50) s where s between n and 5 * n`);
    for (const row of rows) {
      const fraction = RESCALED_V1.score(row.s, row.n);
      assert.equal(Number(row.d), displayToTenth(fraction), `count ${row.n}, sum ${row.s}`);
      assert.equal(row.r, rangeForFraction(fraction), `count ${row.n}, sum ${row.s}`);
    }
  });
});
