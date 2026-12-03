// Database tests for team management (build step 10): access levels,
// removing and giving back access, two-factor resets and login emails.
// Run with PINNACLE_TEST_DATABASE_URL set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { applyAllMigrations, createLogin, psql, psqlAs, psqlAsSecretKey, skipDatabase } from "../testing/database.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;

describe("team management", { skip: skipDatabase }, () => {
  let mike: string, justin: string, coach: string, avery: string, averyClient: string;
  const as = (user: string, sql: string, aal: "aal1" | "aal2" = "aal2") => psqlAs(user, sql, aal);
  const refused = (run: () => unknown, message: RegExp) => assert.throws(run, message);
  const roleOf = (user: string) => psql(`select role from public.app_users where user_id = ${q(user)}`);

  before(() => {
    applyAllMigrations();
    averyClient = psql("select id from public.clients where display_name like 'Avery%'");
    psql(`insert into public.account_invites (email, role, display_name, client_id) values
      ('justin@example.com', 'admin', 'Justin (fake)', null),
      ('coach@example.com', 'coach', 'Casey Coach (fake)', null),
      ('avery@example.com', 'client', 'Avery Fairbrook (fake)', ${q(averyClient)})`);
    mike = createLogin("mike@pinnaclepsychedelicleaders.com");
    justin = createLogin("justin@example.com");
    coach = createLogin("coach@example.com");
    avery = createLogin("avery@example.com");
  });

  test("Admins see every login with its state; no one else can", () => {
    psql(`update auth.users set email_confirmed_at = null where id = ${q(coach)}`);
    psql(
      `insert into auth.mfa_factors (user_id, status) values (${q(mike)}, 'verified'), (${q(justin)}, 'unverified')`,
    );
    const rows = as(
      mike,
      "select email || ':' || role || ':' || state || ':' || two_factor from public.team_logins()",
    ).split("\n");
    assert.deepEqual(rows.sort(), [
      "avery@example.com:client:active:false",
      "coach@example.com:coach:invited:false",
      "justin@example.com:admin:active:false",
      "mike@pinnaclepsychedelicleaders.com:admin:active:true",
    ]);
    psql(`update auth.users set email_confirmed_at = now() where id = ${q(coach)}`);
    refused(() => as(coach, "select * from public.team_logins()"), /Only an Admin/);
    refused(() => as(avery, "select * from public.team_logins()", "aal1"), /Only an Admin/);
    // An Admin who has not passed two-factor login is no Admin.
    refused(() => as(mike, "select * from public.team_logins()", "aal1"), /Only an Admin/);
  });

  test("an Admin moves team members between Admin and coach; the assignments end", () => {
    as(
      mike,
      `insert into public.coach_clients (coach_user_id, client_id, assigned_by) values (${q(coach)}, ${q(averyClient)}, ${q(mike)})`,
    );
    as(mike, `select public.set_access_level(${q(coach)}, 'admin')`);
    assert.equal(roleOf(coach), "admin");
    assert.equal(psql(`select count(*) from public.coach_clients where coach_user_id = ${q(coach)}`), "0");
    as(mike, `select public.set_access_level(${q(coach)}, 'coach')`);
    assert.equal(roleOf(coach), "coach");
  });

  test("access levels: no changing your own, no clients, only Admins", () => {
    refused(() => as(mike, `select public.set_access_level(${q(mike)}, 'coach')`), /your own login/);
    refused(() => as(mike, `select public.set_access_level(${q(avery)}, 'coach')`), /client login stays/);
    refused(() => as(mike, `select public.set_access_level(${q(coach)}, 'client')`), /either an Admin or a coach/);
    refused(() => as(coach, `select public.set_access_level(${q(justin)}, 'coach')`), /Only an Admin/);
    refused(() => as(mike, `select public.set_access_level(${q(coach)}, 'admin')`, "aal1"), /Only an Admin/);
    // The tables themselves cannot be changed directly.
    refused(
      () => as(mike, `update public.app_users set role = 'admin' where user_id = ${q(coach)}`),
      /permission denied/,
    );
    refused(
      () =>
        as(coach, `insert into public.removed_access (user_id, role, display_name) values (${q(mike)}, 'admin', 'x')`),
      /permission denied/,
    );
  });

  test("removing access: the login sees nothing, its sessions end, and sign-in is refused", () => {
    psql(`insert into auth.sessions (user_id) values (${q(avery)}), (${q(avery)})`);
    as(avery, "select 1", "aal1");
    as(mike, `select public.remove_access(${q(avery)})`);
    assert.equal(psql(`select count(*) from auth.sessions where user_id = ${q(avery)}`), "0");
    assert.equal(as(avery, "select count(*) from public.clients", "aal1"), "0");
    assert.equal(as(avery, "select coalesce(public.my_role(), 'none')", "aal1"), "none");
    assert.equal(psql(`select banned_until > now() + interval '50 years' from auth.users where id = ${q(avery)}`), "t");
    assert.equal(as(mike, `select state from public.team_logins() where user_id = ${q(avery)}`), "removed");
    refused(() => as(mike, `select public.remove_access(${q(avery)})`), /already been removed/);
    // Their client record and assessments are untouched.
    assert.equal(psql(`select count(*) from public.clients where id = ${q(averyClient)}`), "1");

    as(mike, `select public.restore_access(${q(avery)})`);
    assert.equal(roleOf(avery), "client");
    assert.equal(psql(`select banned_until is null from auth.users where id = ${q(avery)}`), "t");
    assert.equal(as(avery, "select count(*) from public.clients", "aal1"), "1");
  });

  test("removing access: never your own, only Admins", () => {
    refused(() => as(mike, `select public.remove_access(${q(mike)})`), /your own login/);
    refused(() => as(coach, `select public.remove_access(${q(avery)})`), /Only an Admin/);
    refused(() => as(avery, `select public.restore_access(${q(avery)})`, "aal1"), /Only an Admin|your own/);
    // One Admin removes the other; the remaining one cannot remove themselves, so an Admin always remains.
    as(mike, `select public.remove_access(${q(justin)})`);
    refused(() => as(justin, `select public.restore_access(${q(justin)})`), /Only an Admin|your own/);
    as(mike, `select public.restore_access(${q(justin)})`);
    assert.equal(roleOf(justin), "admin");
  });

  // The same token as before, without signing in again: the session it names may have been ended.
  const withOldToken = (user: string, sql: string) =>
    psql(
      `set role authenticated; set request.jwt.claims = '${JSON.stringify({ sub: user, role: "authenticated", aal: "aal2", session_id: user })}'; ${sql}`,
    );

  test("an ended session loses access at once, though its token has not run out", () => {
    assert.equal(withOldToken(justin, "select count(*) > 0 from public.clients"), "f", "no session yet");
    as(justin, "select 1");
    assert.equal(withOldToken(justin, "select count(*) > 0 from public.clients"), "t");
    psql(`delete from auth.sessions where user_id = ${q(justin)}`);
    assert.equal(withOldToken(justin, "select count(*) from public.clients"), "0");
    assert.equal(withOldToken(justin, "select coalesce(public.my_role(), 'none')"), "none");
    assert.equal(withOldToken(justin, "select public.session_is_current()"), "f");
    as(justin, "select 1");
    assert.equal(withOldToken(justin, "select public.session_is_current()"), "t");
  });

  test("a lost two-factor login is reset by another Admin", () => {
    psql(`insert into auth.mfa_factors (user_id, status) values (${q(justin)}, 'verified')`);
    as(justin, "select 1");
    assert.equal(withOldToken(justin, "select public.my_role()"), "admin");
    refused(() => as(coach, `select public.reset_two_factor(${q(justin)})`), /Only an Admin/);
    refused(() => as(justin, `select public.reset_two_factor(${q(justin)})`), /your own login/);
    as(mike, `select public.reset_two_factor(${q(justin)})`);
    assert.equal(psql(`select count(*) from auth.mfa_factors where user_id = ${q(justin)}`), "0");
    assert.equal(psql(`select count(*) from auth.sessions where user_id = ${q(justin)}`), "0");
    // His old two-factor token no longer works...
    assert.equal(withOldToken(justin, "select coalesce(public.my_role(), 'none')"), "none");
    // ...and until Justin sets up a new authenticator and passes it, he is no Admin.
    assert.equal(as(justin, "select coalesce(public.my_role(), 'none')", "aal1"), "none");
  });

  test("an Admin's login emails are recorded, for active logins of others only", () => {
    const id = as(mike, "select user_id from public.request_login_email('login_invitation', ' Coach@Example.com ')");
    assert.equal(id, coach);
    as(
      mike,
      `select public.finish_login_email((select id from public.login_emails order by created_at desc limit 1), 'sent', null)`,
    );
    assert.equal(psql("select status || ':' || (requested_by is not null) from public.login_emails"), "sent:true");
    refused(
      () =>
        as(mike, "select * from public.request_login_email('password_reset', 'mike@pinnaclepsychedelicleaders.com')"),
      /your own login/,
    );
    refused(
      () => as(mike, "select * from public.request_login_email('password_reset', 'nobody@example.com')"),
      /No login/,
    );
    refused(
      () => as(coach, "select * from public.request_login_email('password_reset', 'avery@example.com')"),
      /Only an Admin/,
    );
    refused(
      () => as(avery, "select * from public.request_login_email('password_reset', 'avery@example.com')", "aal1"),
      /Only an Admin/,
    );
    as(mike, `select public.remove_access(${q(avery)})`);
    refused(
      () => as(mike, "select * from public.request_login_email('password_reset', 'avery@example.com')"),
      /no access/,
    );
    as(mike, `select public.restore_access(${q(avery)})`);
    // The team reads the record; nobody writes it directly.
    assert.equal(as(coach, "select count(*) from public.login_emails"), "0");
    refused(() => as(mike, "delete from public.login_emails"), /permission denied/);
  });

  test("self-service password resets: only through the secret key, a few an hour, and they reveal nothing", () => {
    // Signed-out visitors and signed-in people cannot run the self-service path.
    refused(
      () => psql("set role anon; select * from public.request_login_email('password_reset', 'avery@example.com')"),
      /permission denied/,
    );
    const first = psqlAsSecretKey(
      "select user_id from public.request_login_email('password_reset', 'Avery@example.com')",
    );
    assert.equal(first, avery);
    // Nothing for an unknown address or a removed login (recorded as not sent).
    assert.equal(
      psqlAsSecretKey("select count(*) from public.request_login_email('password_reset', 'nobody@example.com')"),
      "0",
    );
    as(mike, `select public.remove_access(${q(avery)})`);
    assert.equal(
      psqlAsSecretKey("select count(*) from public.request_login_email('password_reset', 'avery@example.com')"),
      "0",
    );
    as(mike, `select public.restore_access(${q(avery)})`);
    // Three an hour per address: the first and the "removed" one count, so one more is allowed.
    assert.equal(
      psqlAsSecretKey("select count(*) from public.request_login_email('password_reset', 'avery@example.com')"),
      "1",
    );
    assert.equal(
      psqlAsSecretKey("select count(*) from public.request_login_email('password_reset', 'avery@example.com')"),
      "0",
    );
    // Invitations cannot be asked for this way.
    refused(
      () => psqlAsSecretKey("select * from public.request_login_email('login_invitation', 'coach@example.com')"),
      /Only a password reset/,
    );
    // The secret key finishes only self-service records, and has no table rights.
    const own = psql("select id from public.login_emails where requested_by is null and status = 'requested' limit 1");
    psqlAsSecretKey(`select public.finish_login_email(${q(own)}, 'held', 'test')`);
    assert.equal(psql(`select status from public.login_emails where id = ${q(own)}`), "held");
    const admins = psql("select id from public.login_emails where requested_by is not null limit 1");
    psql(`update public.login_emails set status = 'requested' where id = ${q(admins)}`);
    psqlAsSecretKey(`select public.finish_login_email(${q(admins)}, 'failed', 'test')`);
    assert.equal(psql(`select status from public.login_emails where id = ${q(admins)}`), "requested");
    refused(() => psqlAsSecretKey("select count(*) from public.login_emails"), /permission denied/);
    refused(() => psqlAsSecretKey(`select public.remove_access(${q(avery)})`), /permission denied/);
  });

  test("invitations: no time limit, but only the newest works, and only until the password is chosen", () => {
    const keyA = "a".repeat(64),
      keyB = "b".repeat(64);
    const opened = (hash: string) => psqlAsSecretKey(`select coalesce(public.open_invitation(${q(hash)}), 'none')`);
    psql(`update auth.users set email_confirmed_at = null where id = ${q(coach)}`);
    as(mike, `select public.set_invitation_key(${q(coach)}, ${q(keyA)})`);
    // Weeks later it still works: nothing about it runs out.
    psql(`update public.login_invitations set created_at = now() - interval '60 days' where user_id = ${q(coach)}`);
    assert.equal(opened(keyA), "coach@example.com");
    // Sending it again replaces the earlier key.
    as(mike, `select public.set_invitation_key(${q(coach)}, ${q(keyB)})`);
    assert.equal(opened(keyA), "none");
    assert.equal(opened(keyB), "coach@example.com");
    // Removing access ends the invitation, and giving access back does not revive it.
    as(mike, `select public.remove_access(${q(coach)})`);
    assert.equal(opened(keyB), "none");
    as(mike, `select public.restore_access(${q(coach)})`);
    assert.equal(opened(keyB), "none");
    as(mike, `select public.set_invitation_key(${q(coach)}, ${q(keyA)})`);
    // Once the password is chosen, the invitation is spent.
    psql(`update auth.users set email_confirmed_at = now() where id = ${q(coach)}`);
    assert.equal(opened(keyA), "none");
    // Only for logins still waiting, only by another Admin, and only the secret key can open one.
    refused(
      () => as(mike, `select public.set_invitation_key(${q(coach)}, ${q(keyB)})`),
      /already chosen|not waiting|invit/i,
    );
    psql(`update auth.users set email_confirmed_at = null where id = ${q(coach)}`);
    refused(() => as(coach, `select public.set_invitation_key(${q(justin)}, ${q(keyB)})`), /Only an Admin/);
    refused(() => as(mike, `select public.set_invitation_key(${q(coach)}, 'not-a-hash')`), /check|key/i);
    refused(() => as(mike, `select public.open_invitation(${q(keyA)})`), /permission denied/);
    refused(() => psql(`set role anon; select public.open_invitation(${q(keyA)})`), /permission denied/);
    refused(() => as(mike, "select * from public.login_invitations"), /permission denied/);
    psql(`update auth.users set email_confirmed_at = now() where id = ${q(coach)}`);
  });

  test("deleting a client profile made by mistake: Admins only, and only while it is empty", () => {
    const mistake = psql("insert into public.clients (display_name) values ('Mistake (fake)') returning id").split(
      "\n",
    )[0];
    psql(
      `insert into public.account_invites (email, role, display_name, client_id) values ('mistake@example.com', 'client', 'Mistake (fake)', ${q(mistake)})`,
    );
    const login = createLogin("mistake@example.com");
    psql(`insert into auth.sessions (user_id) values (${q(login)})`);
    const cohort = psql(
      "insert into public.cohorts (name, starts_on) values ('Delete test cohort', '2027-01-01') returning id",
    ).split("\n")[0];
    psql(`insert into public.cohort_members (cohort_id, client_id) values (${q(cohort)}, ${q(mistake)})`);
    const set = psql("select id from public.question_sets limit 1");
    const assignment = psql(
      `insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind) values (${q(mistake)}, ${q(mistake)}, ${q(set)}, 'pre') returning id`,
    ).split("\n")[0];

    refused(() => as(coach, `select public.delete_empty_client(${q(mistake)})`), /Only an Admin/);
    refused(() => as(login, `select public.delete_empty_client(${q(mistake)})`, "aal1"), /Only an Admin/);
    refused(() => as(mike, `select public.delete_empty_client(${q(mistake)})`, "aal1"), /Only an Admin/);
    refused(() => as(mike, "delete from public.clients"), /permission denied/);

    // One saved answer, even an unfinished one, keeps the profile.
    const question = psql(`select id from public.questions where question_set_id = ${q(set)} limit 1`);
    psql(
      `insert into public.answers (assignment_id, question_id, answer) values (${q(assignment)}, ${q(question)}, 3)`,
    );
    refused(() => as(mike, `select public.delete_empty_client(${q(mistake)})`), /has answers or reports/);
    psql(`delete from public.answers where assignment_id = ${q(assignment)}`);

    as(mike, `select public.delete_empty_client(${q(mistake)})`);
    for (const [table, where] of [
      ["public.clients", `id = ${q(mistake)}`],
      ["public.assignments", `subject_client_id = ${q(mistake)}`],
      ["public.cohort_members", `client_id = ${q(mistake)}`],
      ["public.app_users", `user_id = ${q(login)}`],
      ["auth.users", `id = ${q(login)}`],
      ["auth.sessions", `user_id = ${q(login)}`],
    ])
      assert.equal(psql(`select count(*) from ${table} where ${where}`), "0", table);
    // The cohort itself and everyone else are untouched.
    assert.equal(psql(`select count(*) from public.cohorts where id = ${q(cohort)}`), "1");
    assert.equal(psql(`select count(*) from public.clients where id = ${q(averyClient)}`), "1");
    refused(() => as(mike, `select public.delete_empty_client(${q(mistake)})`), /no such client/i);
  });

  test("deleting a login for good: Admins only, only once its access is removed; the client record stays", () => {
    const client = psql("insert into public.clients (display_name) values ('Tested (fake)') returning id").split(
      "\n",
    )[0];
    psql(
      `insert into public.account_invites (email, role, display_name, client_id) values ('tested@example.com', 'client', 'Mike Test', ${q(client)})`,
    );
    const login = createLogin("tested@example.com");
    const set = psql("select id from public.question_sets limit 1");
    const assignment = psql(
      `insert into public.assignments (subject_client_id, respondent_client_id, question_set_id, kind) values (${q(client)}, ${q(client)}, ${q(set)}, 'pre') returning id`,
    ).split("\n")[0];
    const question = psql(`select id from public.questions where question_set_id = ${q(set)} limit 1`);
    psql(
      `insert into public.answers (assignment_id, question_id, answer) values (${q(assignment)}, ${q(question)}, 4)`,
    );

    refused(() => as(mike, `select public.delete_removed_login(${q(login)})`), /Remove this login.s access first/);
    as(mike, `select public.remove_access(${q(login)})`);
    refused(() => as(coach, `select public.delete_removed_login(${q(login)})`), /Only an Admin/);
    refused(() => as(mike, `select public.delete_removed_login(${q(login)})`, "aal1"), /Only an Admin/);
    refused(() => as(mike, `select public.delete_removed_login(${q(mike)})`), /your own login/);
    refused(() => psql(`set role anon; select public.delete_removed_login(${q(login)})`), /permission denied/);

    as(mike, `select public.delete_removed_login(${q(login)})`);
    assert.equal(psql(`select count(*) from auth.users where id = ${q(login)}`), "0");
    assert.equal(psql(`select count(*) from public.removed_access where user_id = ${q(login)}`), "0");
    // The client, their assessment and answers are all kept.
    assert.equal(psql(`select count(*) from public.clients where id = ${q(client)}`), "1");
    assert.equal(psql(`select count(*) from public.answers where assignment_id = ${q(assignment)}`), "1");
    refused(() => as(mike, `select public.delete_removed_login(${q(login)})`), /access first/);
  });

  test("email library: anyone reads it, only Admins change it, and who changed it is recorded", () => {
    const body = `'{"type":"doc","content":[]}'`;
    const row = `insert into public.email_templates (built_in, subject, body) values ('reminder', 'S', ${body})`;
    refused(() => as(coach, row), /row-level security/);
    refused(() => as(mike, row, "aal1"), /row-level security/);
    refused(() => psql(`set role anon; ${row}`), /permission denied/);
    as(mike, row);
    assert.equal(psql("select updated_by_name from public.email_templates where built_in = 'reminder'"), "Mike Ljubsa");
    as(justin, "update public.email_templates set subject = 'New' where built_in = 'reminder'");
    assert.equal(
      psql("select subject || ':' || updated_by_name from public.email_templates where built_in = 'reminder'"),
      "New:Justin (fake)",
    );
    assert.equal(psql("set role anon; select subject from public.email_templates where built_in = 'reminder'"), "New");
    assert.equal(as(coach, "update public.email_templates set subject = 'x' returning 1"), "");
    // Which built-in email a row is cannot be changed, and added emails need a name.
    refused(() => as(mike, "update public.email_templates set built_in = 'invitation'"), /permission denied/);
    refused(() => as(mike, `insert into public.email_templates (subject, body) values ('S', ${body})`), /check/);
    refused(
      () => as(mike, `insert into public.email_templates (built_in, subject, body) values ('other', 'S', ${body})`),
      /check/,
    );
    refused(() => as(mike, "update public.email_templates set subject = ' '"), /check/);
    as(mike, "delete from public.email_templates where built_in = 'reminder'");
    assert.equal(psql("select count(*) from public.email_templates"), "0");

    // Merge tags.
    refused(
      () => as(coach, "insert into public.email_merge_tags (name, value) values ('booking', 'x')"),
      /row-level security/,
    );
    refused(() => as(mike, "insert into public.email_merge_tags (name, value) values ('Booking!', 'x')"), /check/);
    as(mike, "insert into public.email_merge_tags (name, value) values ('booking link', 'https://example.com')");
    assert.equal(psql("select updated_by_name from public.email_merge_tags"), "Mike Ljubsa");
    // A merge tag pointing to a web address or a file must be one.
    refused(
      () => as(mike, "insert into public.email_merge_tags (name, value, kind) values ('site', 'http://x.org', 'link')"),
      /check/,
    );
    refused(
      () =>
        as(
          mike,
          "insert into public.email_merge_tags (name, value, kind) values ('guide', 'https://x.org/a.pdf', 'file')",
        ),
      /check/,
    );
    refused(
      () =>
        as(
          mike,
          "insert into public.email_merge_tags (name, value, kind, file_name, file_path) values ('guide', 'https://x.org/a.pdf', 'file', 'a.pdf', '../etc/passwd')",
        ),
      /check/,
    );
    as(
      mike,
      "insert into public.email_merge_tags (name, value, kind, file_name, file_path) values ('guide', 'https://x.org/a.pdf', 'file', 'Guide.pdf', 'abc-1/Guide.pdf')",
    );
    as(mike, "delete from public.email_merge_tags");
  });

  test("sending an added email: Admins only, to cohort members with a login only", () => {
    const body = `'{"type":"doc","content":[]}'`;
    const template = as(
      mike,
      `insert into public.email_templates (name, subject, body) values ('Welcome', 'Welcome', ${body}) returning id`,
    ).split("\n")[0];
    const builtIn = as(
      mike,
      `insert into public.email_templates (built_in, subject, body) values ('invitation', 'S', ${body}) returning id`,
    ).split("\n")[0];
    const cohort = psql(
      "insert into public.cohorts (name, starts_on) values ('Send test cohort', '2027-02-01') returning id",
    ).split("\n")[0];
    const member = psql("insert into public.clients (display_name) values ('Sent (fake)') returning id").split("\n")[0];
    const noLogin = psql("insert into public.clients (display_name) values ('No login (fake)') returning id").split(
      "\n",
    )[0];
    const outsider = psql("insert into public.clients (display_name) values ('Outsider (fake)') returning id").split(
      "\n",
    )[0];
    psql(
      `insert into public.cohort_members (cohort_id, client_id) values (${q(cohort)}, ${q(member)}), (${q(cohort)}, ${q(noLogin)})`,
    );
    psql(
      `insert into public.account_invites (email, role, display_name, client_id) values ('sent@example.com', 'client', 'Sent Person', ${q(member)}), ('outsider@example.com', 'client', 'Outsider', ${q(outsider)})`,
    );
    const login = createLogin("sent@example.com");
    createLogin("outsider@example.com");
    const one = (client: string) =>
      q(JSON.stringify([{ client_id: client, subject: "Welcome", text: "Hello", html: "<p>Hello</p>" }]));
    const send = (client: string, t = template) =>
      `select public.queue_custom_emails(${q(t)}, ${q(cohort)}, ${one(client)}::jsonb)`;

    refused(() => as(coach, send(member)), /Only an Admin/);
    refused(() => as(mike, send(member), "aal1"), /Only an Admin/);
    refused(() => psql(`set role anon; ${send(member)}`), /permission denied/);
    refused(() => as(mike, send(member, builtIn)), /no such email/);
    refused(() => as(mike, send(noLogin)), /with a login/);
    refused(() => as(mike, send(outsider)), /with a login/);
    refused(
      () => as(mike, `select public.queue_custom_emails(${q(template)}, ${q(cohort)}, '[]'::jsonb)`),
      /at least one/,
    );

    assert.equal(as(mike, send(member)), "1");
    assert.equal(
      psql(
        `select kind || ':' || to_email || ':' || template_name || ':' || prepared_subject || ':' || status from public.email_outbox where template_id = ${q(template)}`,
      ),
      "custom:sent@example.com:Welcome:Welcome:pending",
    );
    // A removed login is not emailed.
    as(mike, `select public.remove_access(${q(login)})`);
    refused(() => as(mike, send(member)), /with a login/);
    // Deleting the email keeps the record of what was sent.
    as(mike, `delete from public.email_templates where id = ${q(template)}`);
    assert.equal(
      psql(
        "select count(*) || ':' || max(template_name) from public.email_outbox where kind = 'custom' and template_id is null",
      ),
      "1:Welcome",
    );
    as(mike, `delete from public.email_templates where id = ${q(builtIn)}`);
  });
});
