// Database test for the fake test data: loads it with scripts/test-data/load.sql
// exactly as on the live site (the PDFs are stand-ins here; the live loader
// takes real ones from the Deploy Preview), checks what each person then
// sees, and removes it again with remove.sql. Run with
// PINNACLE_TEST_DATABASE_URL set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { before, describe, test } from "node:test";

import { buildReport, type Content } from "../assessments/build.ts";
import { applyAllMigrations, createLogin, databaseUrl, psql, psqlAs, psqlJson, skipDatabase } from "../testing/database.ts";
import { coreBundle, releaseSnapshot } from "./bundle.ts";
import { buildTestDataPlan, fileContent, stamp } from "./plan.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(3000, 32)]).toString("base64");
const scripts = new URL("../../../scripts/test-data/", import.meta.url).pathname;

function runFile(file: string): string {
  return execFileSync("psql", [databaseUrl!, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-f", file], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Supabase's own auth columns and tables that the loader writes, added to the test stand-in. */
function widenAuthStandIn(): void {
  psql(`alter table auth.users
      add column instance_id uuid, add column aud varchar(255), add column role varchar(255),
      add column encrypted_password varchar(255), add column confirmation_token varchar(255),
      add column recovery_token varchar(255), add column email_change_token_new varchar(255),
      add column email_change varchar(255), add column raw_app_meta_data jsonb, add column raw_user_meta_data jsonb,
      add column created_at timestamptz, add column updated_at timestamptz,
      add column is_sso_user boolean not null default false, add column is_anonymous boolean not null default false;
    create table auth.identities (id uuid primary key default gen_random_uuid(), provider_id text not null,
      user_id uuid not null references auth.users (id) on delete cascade, identity_data jsonb not null, provider text not null,
      last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz,
      email text generated always as (lower(identity_data ->> 'email')) stored);
    alter table auth.mfa_factors add column friendly_name text, add column factor_type text,
      add column created_at timestamptz, add column updated_at timestamptz, add column secret text;`);
}

/** Puts the parts where fetch.sql would: the table rows and one release per assessment. */
function stageParts(): void {
  const plan = buildTestDataPlan();
  const lines = [
    "create schema test_data_load;",
    "create table test_data_load.parts (name text primary key, body jsonb not null);",
    `insert into test_data_load.parts values ('core', $json$${JSON.stringify(coreBundle(plan))}$json$);`,
  ];
  plan.assessments.forEach((a, i) => {
    const { designed } = releaseSnapshot(plan, a.id);
    const body = {
      assignment_id: a.id,
      release_id: a.releaseId,
      released_at: stamp(a.releasedAt),
      template_version: designed.templateVersion,
      snapshot: designed,
      pdf_base64: PDF,
    };
    lines.push(`insert into test_data_load.parts values ('release-${i + 1}', $json$${JSON.stringify(body)}$json$);`);
  });
  const file = path.join(mkdtempSync(path.join(tmpdir(), "test-data-")), "parts.sql");
  writeFileSync(file, lines.join("\n"));
  runFile(file);
}

/** Row counts of every public table and the logins, to compare before and after. */
const counts = () =>
  psqlJson<Record<string, number>>(`select json_object_agg(t, n) from (
    select 'auth.users' as t, (select count(*) from auth.users) as n
    union all
    select c.relname, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::bigint
    from pg_class c join pg_namespace s on s.oid = c.relnamespace
    where s.nspname = 'public' and c.relkind = 'r') x`);

describe("fake test data: load and remove", { skip: skipDatabase }, () => {
  let admin: string;
  let before0: Record<string, number>;
  const plan = buildTestDataPlan();

  before(() => {
    applyAllMigrations();
    widenAuthStandIn();
    admin = createLogin("mike@pinnaclepsychedelicleaders.com");
    before0 = counts();
    stageParts();
    runFile(path.join(scripts, "load.sql"));
  });

  test("everything arrives: 3 cohorts of 6, 36 submitted assessments, 36 releases, no email waiting", () => {
    const seen = psqlJson<Record<string, number>>(`select json_build_object(
      'cohorts', (select count(*) from public.cohorts where id::text like '5eed%'),
      'members', (select count(*) from public.cohort_members where cohort_id::text like '5eed%'),
      'submitted', (select count(*) from public.assignments where id::text like '5eed%' and completed_at is not null),
      'answers', (select count(*) from public.answers where assignment_id::text like '5eed%'),
      'releases', (select count(*) from public.report_releases where id::text like '5eed%' and withdrawn_at is null),
      'pending', (select count(*) from public.email_outbox where status = 'pending'),
      'staging', (select count(*) from pg_namespace where nspname = 'test_data_load'))`);
    assert.deepEqual(seen, { cohorts: 3, members: 18, submitted: 36, answers: 36 * 70, releases: 36, pending: 0, staging: 0 });
    // The Admin's own "send waiting emails" finds nothing to send.
    assert.equal(psqlAs(admin, "select count(*) from public.claim_emails(50)"), "0");
  });

  test("every rule the paused triggers enforce is back on", () => {
    const disabled = psql(`select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
      join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and not t.tgisinternal and t.tgenabled <> 'O'`);
    assert.equal(disabled, "0");
    assert.throws(() => psql(`delete from public.report_releases where id::text like '5eed%'`), /cannot be deleted/);
    assert.throws(() => psql(`update public.domain_scores set raw_sum = raw_sum where assignment_id::text like '5eed%'`), /cannot be changed/);
  });

  test("the Admin's reports rebuild from the stored answers, as the live report page does", () => {
    const questions = psqlJson<Content["questions"]>(
      `select json_agg(json_build_object('id', q.id, 'code', q.code, 'domain_id', q.domain_id, 'position', q.position, 'text', q.text, 'reverse_scored', q.reverse_scored))
       from public.questions q join public.question_sets s on s.id = q.question_set_id where s.version = 1`,
    );
    const content = { ...fileContent(), questions };
    for (const a of plan.assessments) {
      const rows = JSON.parse(
        psqlAs(
          admin,
          `select json_build_object(
            'answers', (select json_agg(json_build_object('question_id', question_id, 'answer', answer)) from public.answers where assignment_id = ${q(a.id)}),
            'scores', (select json_agg(json_build_object('domain_id', domain_id, 'formula_version', formula_version, 'question_count', question_count,
                       'raw_sum', raw_sum, 'display_score', display_score, 'score_range', score_range)) from public.domain_scores where assignment_id = ${q(a.id)}))`,
        ),
      ) as { answers: { question_id: string; answer: number }[]; scores: never[] };
      const report = buildReport(content, rows.answers, rows.scores);
      const released = psqlJson<{ sections: { domains: { id: string; displayScore: number; range: number; narrative: string }[] }[] }>(
        `select snapshot from public.report_releases where assignment_id = ${q(a.id)}`,
      );
      const shown = released.sections.flatMap((s) => s.domains).map((d) => [d.id, d.displayScore, d.range, d.narrative.length > 0]);
      const rebuilt = report.sections.flatMap((s) => s.domains).map((d) => [d.id, d.displayScore, d.range, true]);
      assert.deepEqual(shown.sort(), rebuilt.sort(), `${a.clientName} ${a.kind}`);
    }
  });

  test("logins: every client and coach is active, with two-factor where planned; nobody has a password", () => {
    const logins = JSON.parse(
      psqlAs(admin, `select json_agg(json_build_object('email', email, 'state', state, 'two_factor', two_factor, 'role', role)) from public.team_logins() where user_id::text like '5eed%'`),
    ) as { email: string; state: string; two_factor: boolean; role: string }[];
    assert.equal(logins.length, 21);
    assert.ok(logins.every((l) => l.state === "active" && l.email.endsWith("@example.com")));
    assert.equal(logins.filter((l) => l.role === "coach" && l.two_factor).length, 3);
    assert.equal(logins.filter((l) => l.role === "client" && l.two_factor).length, 3);
    assert.equal(psql(`select count(*) from auth.users where id::text like '5eed%' and coalesce(encrypted_password, '') <> ''`), "0");
  });

  test("coaches see their own cohort's six clients, with full results", () => {
    const coach = (email: string) => psql(`select id from auth.users where email = ${q(email)}`);
    const seen = (email: string) =>
      psqlAs(coach(email), `select count(distinct a.subject_client_id) || '/' || count(distinct s.domain_id)
        from public.assignments a left join public.domain_scores s on s.assignment_id = a.id`);
    for (const email of ["elena.marsh@example.com", "tobias.reyne@example.com", "clara.whitfield@example.com"]) {
      assert.equal(seen(email), "6/17", email);
    }
  });

  test("a client sees only their own two released reports and their PDFs", () => {
    const u = plan.users.find((x) => x.role === "client" && !x.twoFactor)!;
    const mine = psqlAs(u.id, `select count(*) from public.report_releases`, "aal1");
    assert.equal(mine, "2");
    const pdf = psqlAs(u.id, `select length(public.released_report_pdf(id)) > 0 from public.report_releases limit 1`, "aal1");
    assert.equal(pdf, "t");
    assert.equal(psqlAs(u.id, `select count(*) from public.clients`, "aal1"), "1");
  });

  test("loading twice is refused; removing leaves the database exactly as it was", () => {
    psql("create schema test_data_load; create table test_data_load.parts (name text primary key, body jsonb not null); insert into test_data_load.parts values ('core', '{\"releases\": []}')");
    assert.throws(() => runFile(path.join(scripts, "load.sql")), /already loaded/);
    // An added email sent by hand to a test-data cohort goes with it too.
    const template = psql(`insert into public.email_templates (name, subject, body)
      values ('Welcome', 'Welcome', '{"type": "doc", "content": []}') returning id`);
    const cohort = plan.cohorts[0];
    const people = JSON.stringify(cohort.clients.map((c) => ({ client_id: c.id, subject: "Welcome", text: "Hello", html: "<p>Hello</p>" })));
    assert.equal(psqlAs(admin, `select public.queue_custom_emails(${q(template)}, ${q(cohort.id)}, ${q(people)}::jsonb)`), "6");
    // So do notes and messages about test-data clients, and private messages with a test-data coach.
    const tobias = psql(`select id from auth.users where email = 'tobias.reyne@example.com'`);
    const client = plan.cohorts[1].clients[0].id;
    psqlAs(admin, `select public.add_client_note(${q(client)}, 'First call', 'Notes from the first call.')`);
    psqlAs(tobias, `select public.send_message(${q(client)}, null, 'About this client.')`);
    psqlAs(tobias, `select public.send_message(null, ${q(admin)}, 'A private word.')`);
    runFile(path.join(scripts, "remove.sql"));
    psql(`delete from public.email_templates where id = ${q(template)}`);
    assert.deepEqual(counts(), before0);
    assert.equal(psql(`select count(*) from pg_namespace where nspname = 'test_data_load'`), "0");
  });
});
