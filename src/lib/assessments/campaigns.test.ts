// Database tests for cohorts, campaigns, progress and autosave (build step 5).
// Each test signs in as a person (see psqlAs) and checks what the database
// itself allows and returns. Run with PINNACLE_TEST_DATABASE_URL set (see
// src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import mikeFixture from "../../../content/fixtures/mike-evolve-pre-2026-11-18.json" with { type: "json" };
import type { Answer } from "../scoring/index.ts";
import { applyAllMigrations, createLogin, psql, psqlAs, psqlJson, skipDatabase } from "../testing/database.ts";
import { buildSubmission, type ScoringContent } from "./build.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const n = (text: string) => Number(text);

describe("cohorts, campaigns, progress and autosave", { skip: skipDatabase }, () => {
  let admin: string, coach: string, avery: string, jordan: string;
  let averyClient: string, jordanClient: string, rowanClient: string, outsider: string;
  let cohort: string, setV1: string, pre: string;
  const as = (user: string, sql: string, aal: "aal1" | "aal2" = "aal2") => psqlAs(user, sql, aal);
  const client = (user: string, sql: string) => psqlAs(user, sql, "aal1");
  const clientId = (name: string) => psql(`select id from public.clients where display_name like ${q(name + "%")}`);
  const campaignAssessment = (campaign: string, c: string) =>
    psql(`select id from public.assignments where campaign_id = ${q(campaign)} and subject_client_id = ${q(c)}`);
  const questionId = (code: string) => psql(`select id from public.questions where code = ${q(code)} and question_set_id = ${q(setV1)}`);
  const saveCall = (id: string, answers: { question_id: string; answer: number }[]) =>
    `select public.save_answers(${q(id)}, ${q(JSON.stringify(answers))}::jsonb)`;

  before(() => {
    applyAllMigrations();
    averyClient = clientId("Avery");
    jordanClient = clientId("Jordan");
    rowanClient = clientId("Rowan");
    outsider = psql("insert into public.clients (display_name) values ('Sasha Outside (fake)') returning id").split("\n")[0];
    psql(`insert into public.account_invites (email, role, display_name, client_id) values
      ('coach@example.com', 'coach', 'Casey Coach (fake)', null),
      ('avery@example.com', 'client', 'Avery Fairbrook (fake)', ${q(averyClient)}),
      ('jordan@example.com', 'client', 'Jordan Ashcombe (fake)', ${q(jordanClient)})`);
    admin = createLogin("mike@pinnaclepsychedelicleaders.com");
    coach = createLogin("coach@example.com");
    avery = createLogin("avery@example.com");
    jordan = createLogin("jordan@example.com");
    psql(`insert into public.coach_clients (coach_user_id, client_id) values (${q(coach)}, ${q(averyClient)})`);
    setV1 = psql("select id from public.question_sets where version = 1");
    cohort = psql("select id from public.cohorts where name = 'Summit January 2027 (fake)'");
  });

  test("the fake cohort is seeded with the three fake clients, and no campaign", () => {
    assert.equal(n(psql(`select count(*) from public.cohort_members where cohort_id = ${q(cohort)}`)), 3);
    assert.equal(n(psql("select count(*) from public.campaigns")), 0);
    // Already locked by the step 2 fake assessments, which were sent it (step 8 rule).
    assert.equal(psql("select locked_at is not null from public.question_sets where version = 1"), "t");
  });

  test("only an Admin who has passed two-factor login adds cohorts and members", () => {
    assert.throws(() => as(coach, `insert into public.cohorts (name, starts_on, created_by) values ('X', '2027-03-01', ${q(coach)})`), /row-level security/);
    assert.throws(() => as(admin, `insert into public.cohorts (name, starts_on, created_by) values ('X', '2027-03-01', ${q(admin)})`, "aal1"), /row-level security/);
    assert.throws(() => client(avery, `insert into public.cohort_members (cohort_id, client_id, added_by) values (${q(cohort)}, ${q(outsider)}, ${q(avery)})`), /row-level security/);
    const other = as(admin, `insert into public.cohorts (name, starts_on, ends_on, created_by) values ('Summit March 2027 (fake)', '2027-03-01', '2027-03-07', ${q(admin)}) returning id`).split("\n")[0];
    as(admin, `insert into public.cohort_members (cohort_id, client_id, added_by) values (${q(other)}, ${q(outsider)}, ${q(admin)})`);
    assert.equal(n(as(admin, "select count(*) from public.cohorts")), 2);
    assert.throws(() => as(admin, `insert into public.cohorts (name, starts_on, ends_on, created_by) values ('Backwards', '2027-03-07', '2027-03-01', ${q(admin)})`), /check constraint/);
  });

  test("starting a campaign locks its question set", () => {
    pre = as(admin, `insert into public.campaigns (cohort_id, kind, question_set_id, due_on, created_by) values (${q(cohort)}, 'pre', ${q(setV1)}, '2027-01-11', ${q(admin)}) returning id`).split("\n")[0];
    assert.equal(psql("select locked_at is not null from public.question_sets where version = 1"), "t");
    assert.throws(() => psql(`update public.questions set text = 'changed' where question_set_id = ${q(setV1)} and code = 'q01'`), /locked/);
  });

  test("a cohort has one pre- and one post-program campaign, on the same question set", () => {
    assert.throws(() => as(admin, `insert into public.campaigns (cohort_id, kind, question_set_id, created_by) values (${q(cohort)}, 'pre', ${q(setV1)}, ${q(admin)})`), /duplicate key/);
    const setV2 = as(admin, `select public.create_question_set_draft(${q(setV1)})`);
    // A draft is refused outright (6 Dec 2026: only live sets can be used).
    assert.throws(() => as(admin, `insert into public.campaigns (cohort_id, kind, question_set_id, created_by) values (${q(cohort)}, 'post', ${q(setV2)}, ${q(admin)})`), /still a draft/);
    assert.equal(psql(`select locked_at is null from public.question_sets where id = ${q(setV2)}`), "t", "a refused campaign locks nothing");
    // A live set that differs from the pre-program one is refused too.
    assert.throws(() => as(coach, `select public.publish_question_set(${q(setV2)})`), /Only an Admin/);
    as(admin, `select public.publish_question_set(${q(setV2)})`);
    assert.equal(psql(`select locked_at is not null from public.question_sets where id = ${q(setV2)}`), "t");
    assert.throws(() => as(admin, `insert into public.campaigns (cohort_id, kind, question_set_id, created_by) values (${q(cohort)}, 'post', ${q(setV2)}, ${q(admin)})`), /same question set/);
  });

  test("a campaign keeps its cohort, kind and question set; only the due date changes; it is never deleted", () => {
    as(admin, `update public.campaigns set due_on = '2027-01-12' where id = ${q(pre)}`);
    assert.equal(psql(`select due_on from public.campaigns where id = ${q(pre)}`), "2027-01-12");
    assert.throws(() => as(admin, `update public.campaigns set kind = 'post' where id = ${q(pre)}`), /permission denied/);
    assert.throws(() => psql(`update public.campaigns set kind = 'post' where id = ${q(pre)}`), /only the due date/);
    assert.throws(() => as(admin, `delete from public.campaigns where id = ${q(pre)}`), /permission denied/);
    as(coach, `update public.campaigns set due_on = '2027-02-01' where id = ${q(pre)}`);
    assert.equal(psql(`select due_on from public.campaigns where id = ${q(pre)}`), "2027-01-12", "a coach's change touches nothing");
  });

  test("sending reaches every cohort member once, and only an Admin can send", () => {
    assert.throws(() => as(coach, `select public.send_campaign(${q(pre)})`), /Only an Admin/);
    assert.throws(() => client(avery, `select public.send_campaign(${q(pre)})`), /Only an Admin/);
    assert.equal(as(admin, `select public.send_campaign(${q(pre)})`), "3");
    assert.equal(as(admin, `select public.send_campaign(${q(pre)})`), "0");
    assert.throws(
      () => as(admin, `insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind, campaign_id) values (${q(outsider)}, ${q(outsider)}, ${q(setV1)}, 'pre', ${q(pre)})`),
      /not a member/,
    );
    // A client added to the cohort later receives it on the next send.
    as(admin, `insert into public.cohort_members (cohort_id, client_id, added_by) values (${q(cohort)}, ${q(outsider)}, ${q(admin)})`);
    assert.equal(as(admin, `select public.send_campaign(${q(pre)})`), "1");
    assert.throws(() => psql(`update public.assignments set campaign_id = null where campaign_id = ${q(pre)}`), /cannot be moved/);
  });

  test("a coach sees the cohort and campaign of their client, and only that client's membership and progress", () => {
    assert.equal(as(coach, "select name from public.cohorts"), "Summit January 2027 (fake)");
    assert.equal(as(coach, "select id from public.campaigns"), pre);
    assert.equal(as(coach, "select client_id from public.cohort_members"), averyClient);
    assert.equal(as(coach, "select assignment_id from public.assessment_progress() where assignment_id in (select id from public.assignments where campaign_id is not null)"), campaignAssessment(pre, averyClient));
    assert.equal(n(as(coach, "select count(*) from public.cohorts", "aal1")), 0, "nothing before two-factor login");
  });

  test("a client autosaves, reads back their own answers to resume, and changes them freely until submitting", () => {
    const mine = campaignAssessment(pre, averyClient);
    client(avery, saveCall(mine, [{ question_id: questionId("q01"), answer: 4 }, { question_id: questionId("q02"), answer: 2 }]));
    client(avery, saveCall(mine, [{ question_id: questionId("q02"), answer: 5 }]));
    assert.deepEqual(
      psqlJson(`set role authenticated; set request.jwt.claims = '${JSON.stringify({ sub: avery, role: "authenticated", aal: "aal1", session_id: avery })}'; select json_agg(answer order by answer) from public.answers`),
      [4, 5],
    );
    assert.equal(client(avery, `select answered || '/' || total from public.assessment_progress() where assignment_id = ${q(mine)}`), "2/70");
    // The Admin and the client's coach see the progress and the raw answers (coaches since 8 Dec 2026).
    assert.equal(as(admin, `select answered from public.assessment_progress() where assignment_id = ${q(mine)}`), "2");
    assert.equal(as(coach, `select answered from public.assessment_progress() where assignment_id = ${q(mine)}`), "2");
    assert.equal(n(as(coach, "select count(*) from public.answers")), 2);
    // Due date visible to the client; cohorts and other members are not.
    assert.equal(client(avery, "select due_on from public.campaigns"), "2027-01-12");
    assert.equal(n(client(avery, "select count(*) from public.cohorts")), 0);
    assert.equal(n(client(avery, "select count(*) from public.cohort_members")), 0);
  });

  test("nobody else can save to a client's assessment, and nothing outside its question set is accepted", () => {
    const averys = campaignAssessment(pre, averyClient);
    const answer = [{ question_id: questionId("q03"), answer: 3 }];
    assert.throws(() => client(jordan, saveCall(averys, answer)), /No such open assessment/);
    assert.throws(() => as(admin, saveCall(averys, answer)), /No such open assessment/);
    assert.throws(() => as(coach, saveCall(averys, answer)), /No such open assessment/);
    assert.equal(n(client(jordan, `select count(*) from public.assessment_progress() where assignment_id = ${q(averys)}`)), 0);
    assert.throws(() => client(avery, saveCall(averys, [{ question_id: questionId("q03"), answer: 7 }])), /check constraint/);
    const foreign = psql("insert into public.question_sets (name, version) values ('Other', 1) returning id").split("\n")[0];
    const stray = psql(`insert into public.questions (question_set_id, code, domain_id, position, text) values (${q(foreign)}, 'q01', 'openness', 1, 'stray') returning id`).split("\n")[0];
    assert.throws(() => client(avery, saveCall(averys, [{ question_id: stray, answer: 3 }])), /not part of this assessment/);
  });

  test("once submitted, autosave stops and the client no longer reads the raw answers", () => {
    const mine = campaignAssessment(pre, averyClient);
    const content: ScoringContent = {
      sections: psqlJson("select json_agg(row_to_json(s)) from (select id, name, position from public.sections) s"),
      domains: psqlJson("select json_agg(row_to_json(d)) from (select id, name, section_id, position, high_score_is_healthy from public.domains) d"),
      questions: psqlJson(`select json_agg(row_to_json(x)) from (select id, code, domain_id, position, text, reverse_scored from public.questions where question_set_id = ${q(setV1)}) x`),
    };
    const submission = buildSubmission(content, mikeFixture.answers as Answer[]);
    client(avery, `select public.submit_assessment(${q(mine)}, ${q(JSON.stringify(submission.answers))}::jsonb, ${q(JSON.stringify(submission.scores))}::jsonb)`);
    assert.equal(n(client(avery, "select count(*) from public.answers")), 0);
    assert.throws(() => client(avery, saveCall(mine, [{ question_id: questionId("q01"), answer: 1 }])), /No such open assessment/);
    assert.equal(client(avery, `select answered from public.assessment_progress() where assignment_id = ${q(mine)}`), "70");
  });

  test("signed-out visitors reach none of it", () => {
    for (const table of ["cohorts", "cohort_members", "campaigns"]) {
      assert.throws(() => psql(`set role anon; select count(*) from public.${table}`), /permission denied/, table);
    }
    assert.throws(() => psql("set role anon; select * from public.assessment_progress()"), /permission denied/);
    assert.throws(() => psql(`set role anon; select public.save_answers(gen_random_uuid(), '[]'::jsonb)`), /permission denied/);
  });

  test("Rowan is untouched by the coach's view", () => {
    assert.equal(n(as(coach, `select count(*) from public.assessment_progress() where assignment_id in (select id from public.assignments where subject_client_id = ${q(rowanClient)})`)), 0);
  });

  test("sending to chosen clients: new ones are sent it, others reminded, submitted left alone", () => {
    const other = as(admin, `insert into public.cohorts (name, starts_on, created_by) values ('Chosen (fake)', '2027-05-01', ${q(admin)}) returning id`).split("\n")[0];
    for (const c of [averyClient, jordanClient, rowanClient])
      as(admin, `insert into public.cohort_members (cohort_id, client_id, added_by) values (${q(other)}, ${q(c)}, ${q(admin)})`);
    const k = as(admin, `insert into public.campaigns (cohort_id, kind, question_set_id, created_by) values (${q(other)}, 'pre', ${q(setV1)}, ${q(admin)}) returning id`).split("\n")[0];
    const sendTo = (who: string[]) =>
      as(admin, `select sent || ',' || reminded || ',' || skipped from public.send_campaign_to(${q(k)}, array[${who.map(q).join(",")}]::uuid[])`);
    assert.equal(psql(`select count(*) from public.assignments where campaign_id = ${q(k)}`), "0", "setting up sends nothing");
    assert.throws(() => as(coach, `select * from public.send_campaign_to(${q(k)}, array[${q(averyClient)}]::uuid[])`), /Only an Admin/);
    assert.equal(sendTo([averyClient]), "1,0,0");
    assert.equal(psql(`select count(*) from public.assignments where campaign_id = ${q(k)}`), "1", "only the chosen client");
    // Avery again (has a login, not submitted): the reminder; Jordan: sent; an outsider: ignored.
    assert.equal(sendTo([averyClient, jordanClient, outsider]), "1,1,0");
    assert.equal(psql(`select count(*) from public.email_outbox e join public.assignments a on a.id = e.assignment_id where a.campaign_id = ${q(k)} and e.kind = 'reminder'`), "1");
    // A second reminder within 24 hours is left alone.
    assert.equal(sendTo([averyClient]), "0,0,1");
    // A submitted assessment is left alone.
    psql(`update public.assignments set completed_at = now() where campaign_id = ${q(k)} and subject_client_id = ${q(jordanClient)}`);
    assert.equal(sendTo([jordanClient]), "0,0,1");
  });
});
