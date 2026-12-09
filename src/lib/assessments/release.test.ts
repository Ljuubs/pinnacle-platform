// Database tests for report release and notification emails (build step 6).
// Each test signs in as a person (see psqlAs) and checks what the database
// itself allows and returns. Run with PINNACLE_TEST_DATABASE_URL set (see
// src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { before, describe, test } from "node:test";

import mikeFixture from "../../../content/fixtures/mike-evolve-pre-2026-11-18.json" with { type: "json" };
import type { Answer } from "../scoring/index.ts";
import { applyAllMigrations, createLogin, psql, psqlAs, psqlJson, skipDatabase } from "../testing/database.ts";
import { buildSubmission, type ScoringContent } from "./build.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const n = (text: string) => Number(text);

/** A stand-in PDF. Since 12 Dec 2026 the file itself goes to storage; the database records where it is and its fingerprint. */
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(3000, 32)]);
const SHA = createHash("sha256").update(PDF).digest("hex");

describe("report release and notification emails", { skip: skipDatabase }, () => {
  let admin: string, admin2: string, coach: string, otherCoach: string, avery: string, jordan: string;
  let averyClient: string, jordanClient: string, rowanClient: string;
  let cohort: string, setV1: string, pre: string;
  let averys: string, jordans: string, rowans: string;
  const as = (user: string, sql: string, aal: "aal1" | "aal2" = "aal2") => psqlAs(user, sql, aal);
  const client = (user: string, sql: string) => psqlAs(user, sql, "aal1");
  const clientId = (name: string) => psql(`select id from public.clients where display_name like ${q(name + "%")}`);
  const outbox = (where = "true") =>
    psqlJson<{ kind: string; to_email: string; status: string }[]>(
      `select coalesce(json_agg(json_build_object('kind', kind, 'to_email', to_email, 'status', status) order by kind, to_email), '[]') from public.email_outbox where ${where}`,
    );

  /** The report data the app would send: every stored score, as the report shows it. */
  const snapshot = (assignment: string, change?: (domains: { id: string; displayScore: number; range: number }[]) => void) => {
    const domains = psqlJson<{ id: string; displayScore: number; range: number }[]>(
      `select json_agg(json_build_object('id', domain_id, 'displayScore', display_score, 'range', score_range)) from public.domain_scores where assignment_id = ${q(assignment)}`,
    );
    change?.(domains);
    return JSON.stringify({ complete: true, formulaVersion: "rescaled-v1", libraryVersion: "Pinnacle Leadership Frameworks v17.0", sections: [{ name: "All", domains }] });
  };
  /** Where the app would put the file: client/assessment/random.pdf. */
  const pathFor = (assignment: string) =>
    `${psql(`select subject_client_id from public.assignments where id = ${q(assignment)}`)}/${assignment}/${randomUUID()}.pdf`;
  const call = (assignment: string, data: string, path = pathFor(assignment), sha = SHA) =>
    `select public.release_report(${q(assignment)}, ${q(path)}, ${q(sha)}, ${PDF.length}, ${q(data)}::jsonb, 'pre-program v3')`;
  const release = (user: string, assignment: string, data = snapshot(assignment), path?: string, sha?: string) =>
    as(user, call(assignment, data, path, sha));
  /** The released file's place and fingerprint, or "" when this person may not have it. */
  const fileOf = (read: (sql: string) => string, release: string) =>
    read(`select coalesce((select pdf_path || ' ' || pdf_sha256 from public.released_report_file(${q(release)})), '')`);

  const submit = (user: string, assignment: string) => {
    const content: ScoringContent = {
      sections: psqlJson("select json_agg(row_to_json(s)) from (select id, name, position from public.sections) s"),
      domains: psqlJson("select json_agg(row_to_json(d)) from (select id, name, section_id, position, high_score_is_healthy from public.domains) d"),
      questions: psqlJson(`select json_agg(row_to_json(x)) from (select id, code, domain_id, position, text, reverse_scored from public.questions where question_set_id = ${q(setV1)}) x`),
    };
    const submission = buildSubmission(content, mikeFixture.answers as Answer[]);
    client(user, `select public.submit_assessment(${q(assignment)}, ${q(JSON.stringify(submission.answers))}::jsonb, ${q(JSON.stringify(submission.scores))}::jsonb)`);
  };

  before(() => {
    applyAllMigrations();
    averyClient = clientId("Avery");
    jordanClient = clientId("Jordan");
    rowanClient = clientId("Rowan");
    psql(`insert into public.account_invites (email, role, display_name, client_id) values
      ('justin@example.com', 'admin', 'Justin (fake)', null),
      ('coach@example.com', 'coach', 'Casey Coach (fake)', null),
      ('other.coach@example.com', 'coach', 'Morgan Coach (fake)', null),
      ('avery@example.com', 'client', 'Avery Fairbrook (fake)', ${q(averyClient)}),
      ('jordan@example.com', 'client', 'Jordan Ashcombe (fake)', ${q(jordanClient)})`);
    admin = createLogin("mike@pinnaclepsychedelicleaders.com");
    admin2 = createLogin("justin@example.com");
    coach = createLogin("coach@example.com");
    otherCoach = createLogin("other.coach@example.com");
    avery = createLogin("Avery@Example.com");
    jordan = createLogin("jordan@example.com");
    // Rowan has no login.
    psql(`insert into public.coach_clients (coach_user_id, client_id) values (${q(coach)}, ${q(averyClient)}), (${q(otherCoach)}, ${q(jordanClient)})`);
    setV1 = psql("select id from public.question_sets where version = 1");
    cohort = psql("select id from public.cohorts where name = 'Summit January 2027 (fake)'");
    pre = as(admin, `insert into public.campaigns (cohort_id, kind, question_set_id, due_on, created_by) values (${q(cohort)}, 'pre', ${q(setV1)}, '2027-01-11', ${q(admin)}) returning id`).split("\n")[0];
  });

  test("sending a campaign invites each client who has a login, and only them", () => {
    assert.equal(as(admin, `select public.send_campaign(${q(pre)})`), "3");
    const of = (c: string) => psql(`select id from public.assignments where campaign_id = ${q(pre)} and subject_client_id = ${q(c)}`);
    averys = of(averyClient);
    jordans = of(jordanClient);
    rowans = of(rowanClient);
    assert.deepEqual(outbox(), [
      { kind: "invitation", to_email: "avery@example.com", status: "pending" },
      { kind: "invitation", to_email: "jordan@example.com", status: "pending" },
    ]);
    const row = psqlJson<Record<string, unknown>>(`select row_to_json(e) from public.email_outbox e where to_email = 'avery@example.com'`);
    assert.equal(row.to_name, "Avery Fairbrook (fake)");
    assert.equal(row.client_name, "Avery Fairbrook (fake)");
    assert.equal(row.assessment_kind, "pre");
    assert.equal(row.due_on, "2027-01-11");
    assert.equal(row.caused_by, admin);
  });

  test("emails hold no results: the outbox has no column for scores, answers or narratives", () => {
    const columns = psql("select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema = 'public' and table_name = 'email_outbox'");
    assert.doesNotMatch(columns, /score|answer|narrative|range/);
  });

  test("the person whose action queued an email claims and finishes it; others cannot", () => {
    assert.equal(n(as(coach, "select count(*) from public.claim_emails(10)")), 0, "a coach caused none of them");
    assert.equal(n(client(avery, "select count(*) from public.claim_emails(10)")), 0);
    assert.throws(() => psql("set role anon; select * from public.claim_emails(10)"), /permission denied/);
    const claimed = psqlJson<{ id: string; to_email: string }[]>(
      `set role authenticated; set request.jwt.claims = '${JSON.stringify({ sub: admin, role: "authenticated", aal: "aal2", session_id: admin })}'; select json_agg(c) from public.claim_emails(10) c`,
    );
    assert.equal(claimed.length, 2);
    assert.equal(n(as(admin, "select count(*) from public.claim_emails(10)")), 0, "a claimed email is not handed out twice");
    const [first, second] = claimed;
    assert.throws(() => as(coach, `select public.finish_email(${q(first.id)}, 'sent', 'msg-1')`), /No such claimed email/);
    as(admin, `select public.finish_email(${q(first.id)}, 'sent', 'msg-1')`);
    as(admin, `select public.finish_email(${q(second.id)}, 'held', null, 'Not on the allowed list.')`);
    assert.deepEqual(
      outbox().map((e) => e.status).sort(),
      ["held", "sent"],
    );
    assert.throws(() => as(admin, `select public.finish_email(${q(first.id)}, 'failed')`), /No such claimed email/, "a finished email stays finished");
  });

  test("a refused email is tried again later, up to five times, and an email left for a day expires", () => {
    psql(`insert into public.email_outbox (kind, to_email, to_name, assignment_id, client_name, assessment_kind, caused_by)
          values ('reminder', 'avery@example.com', 'Avery', ${q(averys)}, 'Avery', 'pre', ${q(admin)})`);
    for (let attempt = 1; attempt <= 5; attempt++) {
      const id = as(admin, "select id from public.claim_emails(10)");
      assert.ok(id, `attempt ${attempt} claims it`);
      as(admin, `select public.finish_email(${q(id)}, 'failed', null, 'refused')`);
    }
    assert.equal(as(admin, "select count(*) from public.claim_emails(10)"), "0");
    assert.equal(psql("select status from public.email_outbox where kind = 'reminder'"), "failed");
    psql("delete from public.email_outbox where kind = 'reminder'");

    psql(`insert into public.email_outbox (kind, to_email, to_name, assignment_id, client_name, assessment_kind, caused_by, created_at)
          values ('reminder', 'avery@example.com', 'Avery', ${q(averys)}, 'Avery', 'pre', ${q(admin)}, now() - interval '25 hours')`);
    assert.equal(as(admin, "select count(*) from public.claim_emails(10)"), "0");
    assert.equal(psql("select status from public.email_outbox where kind = 'reminder'"), "expired");
    psql("delete from public.email_outbox where kind = 'reminder'");
  });

  test("an Admin or the client's own coach sends a reminder, at most once a day; nobody else", () => {
    assert.throws(() => as(otherCoach, `select public.send_reminder(${q(averys)})`), /No such assessment/);
    assert.throws(() => client(jordan, `select public.send_reminder(${q(averys)})`), /No such assessment/);
    assert.throws(() => as(coach, `select public.send_reminder(${q(averys)})`, "aal1"), /No such assessment/, "not before two-factor login");
    as(coach, `select public.send_reminder(${q(averys)})`);
    assert.throws(() => as(admin, `select public.send_reminder(${q(averys)})`), /last 24 hours/);
    assert.throws(() => as(admin, `select public.send_reminder(${q(rowans)})`), /no login/);
    assert.equal(n(as(coach, "select count(*) from public.claim_emails(10)")), 1, "the coach delivers their own reminder");
    assert.ok(as(coach, `select last_reminded_at is not null from public.last_reminders() where assignment_id = ${q(averys)}`) === "t");
    assert.equal(n(as(coach, `select count(*) from public.last_reminders() where assignment_id = ${q(jordans)}`)), 0, "only their own clients' dates");
    assert.equal(n(as(coach, "select count(*) from public.email_outbox")), 0, "coaches cannot read the outbox");
  });

  test("submitting tells every Admin and the client's coaches, and the client delivers those emails", () => {
    psql("delete from public.email_outbox");
    submit(avery, averys);
    assert.deepEqual(outbox("kind = 'submitted'").map((e) => e.to_email), ["coach@example.com", "justin@example.com", "mike@pinnaclepsychedelicleaders.com"]);
    assert.equal(n(client(avery, "select count(*) from public.claim_emails(10)")), 3);
    assert.throws(() => as(coach, `select public.send_reminder(${q(averys)})`), /already been submitted/);
  });

  test("only an Admin or the client's coach releases, only a submitted report, and only with the stored scores", () => {
    assert.throws(() => as(otherCoach, call(averys, snapshot(averys))), /Only an Admin or the client's coach/);
    assert.throws(() => as(coach, call(averys, snapshot(averys)), "aal1"), /Only an Admin or the client's coach/, "not before two-factor login");
    assert.throws(() => client(avery, call(averys, snapshot(averys))), /Only an Admin or the client's coach/);
    assert.throws(() => release(coach, averys, snapshot(averys, (d) => (d[0].range = d[0].range === 5 ? 4 : 5))), /do not match/, "the coach is held to the same checks");
    assert.throws(() => release(admin, jordans, snapshot(averys)), /not been submitted/);
    assert.throws(() => release(admin, averys, snapshot(averys, (d) => (d[0].range = d[0].range === 5 ? 4 : 5))), /do not match/, "a wrong score range");
    assert.throws(() => release(admin, averys, snapshot(averys, (d) => (d[0].displayScore += 0.1))), /do not match/, "a wrong score");
    assert.throws(() => release(admin, averys, snapshot(averys, (d) => d.pop())), /do not match/, "a missing domain");
    assert.throws(() => release(admin, averys, snapshot(averys, (d) => d.push(d[0]))), /do not match/, "a domain twice");
    assert.throws(() => release(admin, averys, snapshot(averys).replace('"complete":true', '"complete":false')), /complete report/);
    assert.throws(() => release(admin, averys, snapshot(averys), pathFor(jordans)), /not in the right place/, "a file filed under another client");
    assert.throws(() => release(admin, averys, snapshot(averys), `${averyClient}/${averys}/../x.pdf`), /not in the right place/);
    assert.throws(() => release(admin, averys, snapshot(averys), undefined, "not-a-fingerprint"), /fingerprint/);
    assert.equal(n(psql("select count(*) from public.report_releases")), 0);
  });

  test("before release the client sees nothing; after release, their report and a 'report ready' email", () => {
    assert.equal(n(client(avery, "select count(*) from public.report_releases")), 0);
    psql("delete from public.email_outbox");
    const released = release(admin, averys);
    assert.throws(() => release(admin, averys), /already been released/);
    const row = psqlJson<Record<string, unknown>>(`select row_to_json(r) from (select client_id, kind, pdf_sha256, template_version, released_by from public.report_releases) r`);
    assert.equal(row.client_id, averyClient);
    assert.equal(row.released_by, admin);
    assert.equal(row.template_version, "pre-program v3");
    assert.match(String(row.pdf_sha256), /^[0-9a-f]{64}$/);
    assert.deepEqual(outbox(), [{ kind: "report_ready", to_email: "avery@example.com", status: "pending" }]);

    assert.equal(client(avery, "select id from public.report_releases"), released);
    const file = fileOf((sql) => client(avery, sql), released);
    assert.match(file, new RegExp(`^${averyClient}/${averys}/[0-9a-f-]{36}\\.pdf ${SHA}$`));
    assert.equal(fileOf((sql) => as(admin, sql), released), file);
    // Other clients and coaches see neither the copy nor (other coaches) that it exists.
    assert.equal(fileOf((sql) => client(jordan, sql), released), "");
    assert.equal(n(client(jordan, "select count(*) from public.report_releases")), 0);
    assert.equal(as(coach, "select id from public.report_releases"), released, "the client's coach sees that it is released");
    assert.equal(fileOf((sql) => as(coach, sql), released), file, "and, since 8 Dec 2026, the copy");
    assert.equal(fileOf((sql) => as(otherCoach, sql), released), "");
    assert.equal(n(as(otherCoach, "select count(*) from public.report_releases")), 0);
    // The PDF and snapshot columns are not readable directly, even by the client it belongs to.
    assert.throws(() => client(avery, "select pdf from public.report_releases"), /permission denied/);
    assert.throws(() => as(admin, "select snapshot from public.report_releases"), /permission denied/);
    assert.throws(() => psql("set role anon; select count(*) from public.report_releases"), /permission denied/);
  });

  test("a released copy never changes; an Admin withdraws it, and can release it again", () => {
    const released = psql("select id from public.report_releases where withdrawn_at is null");
    assert.throws(() => psql(`update public.report_releases set template_version = 'x' where id = ${q(released)}`), /only withdrawn/);
    assert.throws(() => psql(`delete from public.report_releases where id = ${q(released)}`), /cannot be deleted/);
    assert.throws(() => as(admin, `update public.report_releases set withdrawn_at = now() where id = ${q(released)}`), /permission denied/);
    assert.throws(() => as(otherCoach, `select public.withdraw_report(${q(released)})`), /No such released report/);
    as(admin2, `select public.withdraw_report(${q(released)})`);
    assert.throws(() => as(admin, `select public.withdraw_report(${q(released)})`), /No such released report/);
    assert.equal(n(client(avery, "select count(*) from public.report_releases")), 0);
    assert.equal(fileOf((sql) => client(avery, sql), released), "");
    const again = release(admin, averys);
    assert.notEqual(again, released);
    assert.equal(n(psql(`select count(*) from public.report_releases where assignment_id = ${q(averys)}`)), 2, "the withdrawn copy is kept");
  });

  test("the client's own coach withdraws and releases too (Mike, 8 Dec 2026)", () => {
    const current = psql(`select id from public.report_releases where assignment_id = ${q(averys)} and withdrawn_at is null`);
    as(coach, `select public.withdraw_report(${q(current)})`);
    assert.equal(psql(`select withdrawn_by from public.report_releases where id = ${q(current)}`), coach);
    psql("delete from public.email_outbox");
    const byCoach = release(coach, averys);
    assert.equal(psql(`select released_by from public.report_releases where id = ${q(byCoach)}`), coach);
    assert.deepEqual(outbox(), [{ kind: "report_ready", to_email: "avery@example.com", status: "pending" }]);
    assert.equal(n(as(coach, "select count(*) from public.claim_emails(10)")), 1, "the coach delivers the email their release caused");
    assert.equal(client(avery, "select id from public.report_releases"), byCoach);
  });

  test("a client with no login is released to silently, with no email", () => {
    psql("delete from public.email_outbox");
    // Rowan answers through a test login created after the campaign was sent.
    psql(`insert into public.account_invites (email, role, display_name, client_id) values ('rowan@example.com', 'client', 'Rowan Ellery (fake)', ${q(rowanClient)})`);
    const rowan = createLogin("rowan@example.com");
    submit(rowan, rowans);
    psql(`delete from public.app_users where user_id = ${q(rowan)}`);
    psql("delete from public.email_outbox");
    release(admin, rowans);
    assert.deepEqual(outbox(), []);
  });
});
