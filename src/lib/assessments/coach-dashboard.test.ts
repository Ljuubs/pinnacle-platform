// Database tests for the coach and therapist dashboard (8 Dec 2026): notes on
// clients, team messages, and the dashboard summaries. Each test signs in as
// a person (see psqlAs) and checks what the database itself allows and
// returns. Run with PINNACLE_TEST_DATABASE_URL set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { applyAllMigrations, createLogin, psql, psqlAs, psqlJson, skipDatabase } from "../testing/database.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const n = (text: string) => Number(text);

describe("coach dashboard: notes, messages and summaries", { skip: skipDatabase }, () => {
  let admin: string, admin2: string, coach: string, therapist: string, otherCoach: string, avery: string;
  let averyClient: string, jordanClient: string;
  const as = (user: string, sql: string, aal: "aal1" | "aal2" = "aal2") => psqlAs(user, sql, aal);
  const client = (user: string, sql: string) => psqlAs(user, sql, "aal1");
  const clientId = (name: string) => psql(`select id from public.clients where display_name like ${q(name + "%")}`);
  const note = (user: string, clientUuid: string, subject: string, body = "Something worth keeping.") =>
    as(user, `select public.add_client_note(${q(clientUuid)}, ${q(subject)}, ${q(body)})`);
  const aboutClient = (user: string, clientUuid: string, body: string) =>
    as(user, `select public.send_message(${q(clientUuid)}, null, ${q(body)})`);
  const direct = (user: string, to: string, body: string) => as(user, `select public.send_message(null, ${q(to)}, ${q(body)})`);
  const count = (user: string, table: string) => n(as(user, `select count(*) from public.${table}`));

  before(() => {
    applyAllMigrations();
    averyClient = clientId("Avery");
    jordanClient = clientId("Jordan");
    psql(`insert into public.account_invites (email, role, display_name, client_id) values
      ('justin@example.com', 'admin', 'Justin (fake)', null),
      ('coach@example.com', 'coach', 'Casey Coach (fake)', null),
      ('therapist@example.com', 'coach', 'Sasha Therapist (fake)', null),
      ('other.coach@example.com', 'coach', 'Morgan Coach (fake)', null),
      ('avery@example.com', 'client', 'Avery Fairbrook (fake)', ${q(averyClient)})`);
    admin = createLogin("mike@pinnaclepsychedelicleaders.com");
    admin2 = createLogin("justin@example.com");
    coach = createLogin("coach@example.com");
    therapist = createLogin("therapist@example.com");
    otherCoach = createLogin("other.coach@example.com");
    avery = createLogin("avery@example.com");
    // Casey and Sasha both work with Avery; Morgan works with Jordan.
    psql(`insert into public.coach_clients (coach_user_id, client_id) values
      (${q(coach)}, ${q(averyClient)}), (${q(therapist)}, ${q(averyClient)}), (${q(otherCoach)}, ${q(jordanClient)})`);
  });

  test("a coach writes notes with a subject on their own clients; the client's team and the Admins read them", () => {
    note(coach, averyClient, "Coaching session 1");
    note(therapist, averyClient, "First conversation");
    note(admin, averyClient, "Check-in with the coach");
    assert.equal(count(coach, "client_notes"), 3);
    assert.equal(count(therapist, "client_notes"), 3);
    assert.equal(count(admin2, "client_notes"), 3);
    assert.equal(count(otherCoach, "client_notes"), 0, "another coach sees none");
    assert.equal(n(client(avery, "select count(*) from public.client_notes")), 0, "the client never sees notes");
    const row = psqlJson<Record<string, string>>(
      `select row_to_json(x) from (select author_user_id, author_name, author_role, subject from public.client_notes where subject = 'Coaching session 1') x`,
    );
    assert.deepEqual(row, { author_user_id: coach, author_name: "Casey Coach (fake)", author_role: "coach", subject: "Coaching session 1" });
  });

  test("nobody writes notes on someone else's client, without a subject, or without two-factor login", () => {
    assert.throws(() => note(otherCoach, averyClient, "Not mine"), /No such client/);
    assert.throws(() => client(avery, `select public.add_client_note(${q(averyClient)}, 'Me', 'About me')`), /No such client/);
    assert.throws(() => as(coach, `select public.add_client_note(${q(averyClient)}, 'x', 'y')`, "aal1"), /No such client/);
    assert.throws(() => note(coach, averyClient, "   "), /check constraint/);
    assert.throws(() => note(coach, averyClient, "Subject", "  "), /check constraint/);
    assert.throws(() => as(coach, `insert into public.client_notes (client_id, author_name, author_role, subject, body) values (${q(averyClient)}, 'X', 'coach', 'S', 'B')`), /permission denied/);
  });

  test("notes are never changed or deleted, not even by the database owner", () => {
    assert.throws(() => psql("update public.client_notes set body = 'changed'"), /cannot be changed or deleted/);
    assert.throws(() => psql("delete from public.client_notes"), /cannot be changed or deleted/);
    assert.throws(() => as(admin, "update public.client_notes set body = 'changed'"), /permission denied/);
  });

  test("a conversation about a client is open to the client's coaches and every Admin, and no one else", () => {
    const conv = aboutClient(therapist, averyClient, "Rest and recovery came up several times.");
    assert.equal(aboutClient(coach, averyClient, "Thank you, I will open with it."), conv, "the same conversation");
    assert.equal(aboutClient(admin, averyClient, "Shall we look at it together?"), conv);
    assert.equal(count(coach, "messages"), 3);
    assert.equal(count(admin2, "messages"), 3, "Admins read coaches' conversations about clients (Mike, 8 Dec 2026)");
    assert.equal(count(otherCoach, "messages"), 0);
    assert.equal(n(client(avery, "select count(*) from public.messages")), 0);
    assert.throws(() => aboutClient(otherCoach, averyClient, "Hello"), /No such client/);
    assert.throws(() => client(avery, `select public.send_message(${q(averyClient)}, null, 'Hi')`), /Only the team/);
    assert.equal(psql(`select author_name from public.messages order by created_at limit 1`), "Sasha Therapist (fake)");
  });

  test("a private conversation is open to its two people only, Admins included", () => {
    const conv = direct(coach, otherCoach, "Could we swap notes on the March cohort?");
    assert.equal(direct(otherCoach, coach, "Of course."), conv, "either way round, one conversation");
    assert.equal(n(as(otherCoach, `select count(*) from public.messages where conversation_id = ${q(conv)}`)), 2);
    assert.equal(n(as(admin, `select count(*) from public.messages where conversation_id = ${q(conv)}`)), 0);
    assert.equal(n(as(therapist, `select count(*) from public.messages where conversation_id = ${q(conv)}`)), 0);
    assert.throws(() => direct(coach, coach, "Me"), /someone else/);
    assert.throws(() => direct(coach, avery, "Hi Avery"), /No such team member/, "never to a client");
    assert.throws(() => as(coach, `select public.send_message(${q(averyClient)}, ${q(admin)}, 'Both')`), /either about a client or to one/);
    assert.throws(() => psql("delete from public.messages"), /cannot be changed or deleted/);
  });

  test("read marks: writing marks a conversation read for the writer; each person sees only their own", () => {
    const conv = psql(`select id from public.conversations where client_id = ${q(averyClient)}`);
    assert.equal(count(coach, "conversation_reads"), 2, "the two conversations Casey wrote in");
    as(admin2, `select public.mark_conversation_read(${q(conv)})`);
    assert.equal(n(as(admin2, "select count(*) from public.conversation_reads")), 1);
    assert.throws(() => as(therapist, `select public.mark_conversation_read((select id from public.conversations where member_a is not null))`), /No such conversation/);
  });

  test("the team directory lists Admins and coaches, never clients, and only for the team", () => {
    const names = psqlJson<string[]>("select json_agg(display_name) from public.app_users where role in ('admin', 'coach')");
    assert.equal(n(as(coach, "select count(*) from public.team_directory()")), names.length);
    assert.equal(n(as(coach, "select count(*) from public.team_directory() where role = 'client'")), 0);
    assert.equal(n(client(avery, "select count(*) from public.team_directory()")), 0);
    assert.equal(n(as(coach, `select count(*) from public.client_team(${q(averyClient)})`)), 2, "Casey and Sasha");
    assert.equal(n(as(otherCoach, `select count(*) from public.client_team(${q(averyClient)})`)), 0);
  });

  test("a coach sees their own activity and totals; an Admin sees any coach's; another coach sees none", () => {
    const coachKinds = as(coach, `select string_agg(distinct kind, ',' order by kind) from public.team_activity(${q(coach)}, 50)`);
    assert.equal(coachKinds, "message,note");
    assert.equal(n(as(admin, `select count(*) from public.team_activity(${q(coach)}, 50)`)), n(as(coach, `select count(*) from public.team_activity(${q(coach)}, 50)`)) - 1,
      "the Admin does not see Casey's private conversation with Morgan");
    assert.equal(n(as(otherCoach, `select count(*) from public.team_activity(${q(coach)}, 50)`)), 0);
    assert.equal(as(coach, `select clients || '/' || notes || '/' || messages from public.team_member_totals(${q(coach)})`), "1/1/2");
    assert.equal(n(as(otherCoach, `select count(*) from public.team_member_totals(${q(coach)})`)), 0);
  });

  test("an empty client the team has written about is kept", () => {
    assert.throws(() => as(admin, `select public.delete_empty_client(${q(averyClient)})`), /notes or messages/);
  });
});
