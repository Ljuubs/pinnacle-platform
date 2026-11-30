// Database tests for logins and access rules (build step 3): who can see and
// do what. Each test signs in as a person (see psqlAs) and checks what the
// database itself returns, so the rules hold whatever the screens do.
// Run with PINNACLE_TEST_DATABASE_URL set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import mikeFixture from "../../../content/fixtures/mike-evolve-pre-2026-11-18.json" with { type: "json" };
import type { Answer } from "../scoring/index.ts";
import { applyAllMigrations, createLogin, psql, psqlAs, psqlJson, skipDatabase } from "../testing/database.ts";
import { buildSubmission, type Content } from "./build.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const n = (text: string) => Number(text);

function loadContent(): Content {
  return {
    sections: psqlJson("select json_agg(row_to_json(s)) from (select id, name, position from public.sections) s"),
    domains: psqlJson("select json_agg(row_to_json(d)) from (select id, name, section_id, position, high_score_is_healthy from public.domains) d"),
    questions: psqlJson("select json_agg(row_to_json(x)) from (select id, code, domain_id, position, text, reverse_scored from public.questions) x"),
    narratives: psqlJson("select json_agg(row_to_json(x)) from (select domain_id, score_range, body from public.narratives) x"),
  };
}

const clientId = (name: string) => psql(`select id from public.clients where display_name like ${q(name + "%")}`);
const assignmentOf = (client: string) => psql(`select id from public.assignments where subject_client_id = ${q(client)} order by created_at limit 1`);

describe("logins and access rules", { skip: skipDatabase }, () => {
  let admin: string, coach: string, otherCoach: string, avery: string, jordan: string;
  let averyClient: string, jordanClient: string, averyAssessment: string, jordanAssessment: string;
  const as = (user: string, sql: string, aal: "aal1" | "aal2" = "aal2") => psqlAs(user, sql, aal);
  const count = (user: string, table: string, aal: "aal1" | "aal2" = "aal2") => n(as(user, `select count(*) from public.${table}`, aal));

  before(() => {
    applyAllMigrations();
    const content = loadContent();
    averyClient = clientId("Avery");
    jordanClient = clientId("Jordan");
    psql(`insert into public.account_invites (email, role, display_name, client_id) values
      ('coach@example.com', 'coach', 'Casey Coach (fake)', null),
      ('other.coach@example.com', 'coach', 'Morgan Coach (fake)', null),
      ('avery@example.com', 'client', 'Avery Fairbrook (fake)', ${q(averyClient)}),
      ('jordan@example.com', 'client', 'Jordan Ashcombe (fake)', ${q(jordanClient)})`);
    // Mike's invite is seeded by the migration; the address's capitals and spaces do not matter.
    admin = createLogin(" Mike@PinnaclePsychedelicLeaders.com ");
    coach = createLogin("coach@example.com");
    otherCoach = createLogin("other.coach@example.com");
    avery = createLogin("avery@example.com");
    jordan = createLogin("jordan@example.com");

    averyAssessment = assignmentOf(averyClient);
    jordanAssessment = assignmentOf(jordanClient);
    const submission = buildSubmission(content, mikeFixture.answers as Answer[]);
    const submit = (id: string) =>
      `select public.submit_assessment(${q(id)}, ${q(JSON.stringify(submission.answers))}::jsonb, ${q(JSON.stringify(submission.scores))}::jsonb)`;
    as(avery, submit(averyAssessment), "aal1");
    as(jordan, submit(jordanAssessment), "aal1");
  });

  test("a new login picks up its invite; the first Admin is Mike", () => {
    assert.equal(psql(`select role || ' ' || display_name from public.app_users where user_id = ${q(admin)}`), "admin Mike Ljubsa");
    assert.equal(psql(`select role from public.app_users where user_id = ${q(avery)}`), "client");
    assert.equal(n(psql("select count(*) from public.account_invites")), 0);
    const stranger = createLogin("nobody@example.com");
    assert.equal(n(psql(`select count(*) from public.app_users where user_id = ${q(stranger)}`)), 0);
  });

  test("an Admin who has passed two-factor login sees everything", () => {
    assert.equal(count(admin, "clients"), 3);
    assert.equal(count(admin, "assignments"), 3);
    assert.equal(count(admin, "narratives"), 85);
    assert.equal(count(admin, "domain_scores"), 34);
    assert.equal(count(admin, "answers"), 140);
    assert.equal(count(admin, "app_users"), 5);
  });

  test("the team sees nothing until two-factor login is passed", () => {
    for (const user of [admin, coach]) {
      for (const table of ["clients", "assignments", "narratives", "questions", "domain_scores", "answers"]) {
        assert.equal(count(user, table, "aal1"), 0, table);
      }
    }
    assert.throws(() => as(admin, "insert into public.clients (display_name) values ('Sneaky (fake)')", "aal1"), /row-level security/);
  });

  test("a coach with no clients sees no clients, but can read the content", () => {
    assert.equal(count(coach, "clients"), 0);
    assert.equal(count(coach, "assignments"), 0);
    assert.equal(count(coach, "narratives"), 85);
    assert.equal(count(coach, "questions"), 70);
  });

  test("a coach assigned a client sees that client and their assessments, but no results until a section is opened", () => {
    as(admin, `insert into public.coach_clients (coach_user_id, client_id, assigned_by) values (${q(coach)}, ${q(averyClient)}, ${q(admin)})`);
    assert.equal(as(coach, "select display_name from public.clients"), "Avery Fairbrook (fake)");
    assert.equal(as(coach, "select id from public.assignments"), averyAssessment);
    assert.equal(count(coach, "domain_scores"), 0);
    assert.equal(count(coach, "answers"), 0);
    assert.equal(count(otherCoach, "clients"), 0);
  });

  test("opening one report section shows the coach that section's scores and answers, and nothing else", () => {
    as(admin, `insert into public.coach_sections (coach_user_id, client_id, section_id, opened_by) values (${q(coach)}, ${q(averyClient)}, 'attachment', ${q(admin)})`);
    const domains = n(psql("select count(*) from public.domains where section_id = 'attachment'"));
    const questions = n(psql("select count(*) from public.questions q join public.domains d on d.id = q.domain_id where d.section_id = 'attachment'"));
    assert.ok(domains > 0 && questions > 0);
    assert.equal(count(coach, "domain_scores"), domains);
    assert.equal(count(coach, "answers"), questions);
    assert.equal(
      n(as(coach, "select count(*) from public.domain_scores s join public.domains d on d.id = s.domain_id where d.section_id <> 'attachment'")),
      0,
    );
    // Only for that client: Jordan's results stay hidden.
    assert.equal(n(as(coach, `select count(*) from public.domain_scores where assignment_id = ${q(jordanAssessment)}`)), 0);
  });

  test("taking a coach off a client closes their sections too", () => {
    as(admin, `insert into public.coach_clients (coach_user_id, client_id, assigned_by) values (${q(otherCoach)}, ${q(jordanClient)}, ${q(admin)});
      insert into public.coach_sections (coach_user_id, client_id, section_id, opened_by) values (${q(otherCoach)}, ${q(jordanClient)}, 'outer-leadership', ${q(admin)})`);
    assert.ok(count(otherCoach, "domain_scores") > 0);
    as(admin, `delete from public.coach_clients where coach_user_id = ${q(otherCoach)}`);
    assert.equal(count(otherCoach, "clients"), 0);
    assert.equal(count(otherCoach, "domain_scores"), 0);
    assert.equal(n(psql(`select count(*) from public.coach_sections where coach_user_id = ${q(otherCoach)}`)), 0);
  });

  test("coaches cannot give themselves clients or sections, or manage logins", () => {
    assert.throws(() => as(coach, `insert into public.coach_clients (coach_user_id, client_id, assigned_by) values (${q(coach)}, ${q(jordanClient)}, ${q(coach)})`), /row-level security/);
    assert.throws(() => as(coach, `insert into public.coach_sections (coach_user_id, client_id, section_id, opened_by) values (${q(coach)}, ${q(averyClient)}, 'psychological-health', ${q(coach)})`), /row-level security/);
    assert.throws(() => as(coach, `insert into public.account_invites (email, role, display_name, created_by) values ('x@example.com', 'admin', 'X', ${q(coach)})`), /row-level security/);
    assert.throws(() => as(coach, "insert into public.clients (display_name) values ('Extra (fake)')"), /row-level security/);
    assert.equal(as(coach, "select count(*) from public.app_users"), "1");
  });

  test("only coaches can be given clients", () => {
    assert.throws(() => as(admin, `insert into public.coach_clients (coach_user_id, client_id, assigned_by) values (${q(avery)}, ${q(jordanClient)}, ${q(admin)})`), /Only a coach/);
  });

  test("an Admin's changes are recorded under their own name", () => {
    assert.throws(() => as(admin, `insert into public.account_invites (email, role, display_name, created_by) values ('y@example.com', 'coach', 'Y', ${q(coach)})`), /row-level security/);
    as(admin, `insert into public.account_invites (email, role, display_name, created_by) values ('y@example.com', 'coach', 'Y', ${q(admin)})`);
    assert.equal(count(admin, "account_invites"), 1);
    as(admin, "delete from public.account_invites where email = 'y@example.com'");
  });

  test("a client sees only their own record and assessments, the questions, and no results or narratives", () => {
    assert.equal(as(avery, "select display_name from public.clients", "aal1"), "Avery Fairbrook (fake)");
    assert.equal(as(avery, "select id from public.assignments", "aal1"), averyAssessment);
    assert.equal(count(avery, "questions", "aal1"), 70);
    for (const table of ["narratives", "domain_scores", "answers", "coach_clients", "coach_sections", "account_invites"]) {
      assert.equal(count(avery, table, "aal1"), 0, table);
    }
    assert.equal(as(avery, "select count(*) from public.app_users", "aal1"), "1");
    assert.throws(() => as(avery, "insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind) select id, id, (select id from public.question_sets limit 1), 'pre' from public.clients", "aal1"), /row-level security/);
  });

  test("nobody can submit someone else's assessment, not even an Admin", () => {
    const fresh = psql(`insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind)
      select ${q(averyClient)}, ${q(averyClient)}, id, 'pre' from public.question_sets limit 1 returning id`).split("\n")[0];
    const call = `select public.submit_assessment(${q(fresh)}, '[]'::jsonb, '[]'::jsonb)`;
    assert.throws(() => as(jordan, call, "aal1"), /No such assessment/);
    assert.throws(() => as(admin, call), /No such assessment/);
    assert.throws(() => as(coach, call), /No such assessment/);
  });

  test("a client who switched two-factor on must use it", () => {
    psql(`insert into auth.mfa_factors (user_id, status) values (${q(jordan)}, 'unverified')`);
    assert.equal(count(jordan, "clients", "aal1"), 1, "a factor not yet confirmed does not count");
    psql(`update auth.mfa_factors set status = 'verified' where user_id = ${q(jordan)}`);
    assert.equal(count(jordan, "clients", "aal1"), 0);
    assert.equal(count(jordan, "questions", "aal1"), 0);
    assert.equal(count(jordan, "clients", "aal2"), 1);
  });
});
