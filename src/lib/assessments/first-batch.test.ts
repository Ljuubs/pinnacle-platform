// Database tests for the first batch of fixes before testers (audit, 9 Dec
// 2026): Coach or Therapist label per team member, email alerts for new
// messages, the unread count, one email address per client, and the note
// templates groundwork. Each test signs in as a person (see psqlAs) and
// checks what the database itself allows. Run with PINNACLE_TEST_DATABASE_URL
// set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { applyAllMigrations, createLogin, psql, psqlAs, psqlJson, skipDatabase } from "../testing/database.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const n = (text: string) => Number(text);

describe("first batch: team roles, message alerts, client email, note templates", { skip: skipDatabase }, () => {
  let admin: string, admin2: string, coach: string, therapist: string, otherCoach: string, avery: string;
  let averyClient: string, jordanClient: string;
  const as = (user: string, sql: string, aal: "aal1" | "aal2" = "aal2") => psqlAs(user, sql, aal);
  const client = (user: string, sql: string) => psqlAs(user, sql, "aal1");
  const clientId = (name: string) => psql(`select id from public.clients where display_name like ${q(name + "%")}`);
  const aboutClient = (user: string, clientUuid: string, body: string) =>
    as(user, `select public.send_message(${q(clientUuid)}, null, ${q(body)})`);
  const direct = (user: string, to: string, body: string) => as(user, `select public.send_message(null, ${q(to)}, ${q(body)})`);
  const alerts = () =>
    psqlJson<string[]>(
      "select coalesce(json_agg(to_email order by to_email), '[]') from public.email_outbox where kind = 'message'",
    );
  const unread = (user: string) => n(as(user, "select public.unread_conversations()"));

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
    psql(`insert into public.coach_clients (coach_user_id, client_id) values
      (${q(coach)}, ${q(averyClient)}), (${q(otherCoach)}, ${q(jordanClient)})`);
    psql(`insert into public.coach_clients (coach_user_id, client_id) values (${q(therapist)}, ${q(averyClient)})`);
    as(admin, `select public.set_team_title(${q(therapist)}, 'therapist')`);
  });

  test("each team member is labelled Coach or Therapist; only an Admin sets it", () => {
    assert.equal(n(psql(`select count(*) from public.client_team(${q(averyClient)})`)), 0, "nobody signed in sees no one");
    const asCoach = JSON.parse(as(coach, `select json_agg(title order by display_name) from public.client_team(${q(averyClient)})`));
    assert.deepEqual(asCoach, ["coach", "therapist"], "Casey is a coach (the default) and Sasha a therapist");
    const directory = JSON.parse(
      as(coach, `select json_object_agg(display_name, title) from public.team_directory() where user_id in (${q(therapist)}, ${q(admin)})`),
    );
    assert.equal(directory["Sasha Therapist (fake)"], "therapist");
    assert.equal(n(as(coach, "select count(*) from public.team_titles")), 1, "the team reads the labels");
    assert.equal(as(therapist, `select public.team_title_of(${q(therapist)})`), "therapist");
    assert.equal(as(therapist, `select public.team_title_of(${q(admin)})`), "admin");

    assert.throws(() => as(coach, `select public.set_team_title(${q(therapist)}, 'coach')`), /Only an Admin/);
    assert.throws(() => as(coach, `insert into public.team_titles (user_id, title) values (${q(coach)}, 'therapist')`), /permission denied/);
    assert.throws(() => as(admin, `update public.team_titles set title = 'coach'`), /permission denied/, "only through the function");
    assert.throws(() => as(admin, `select public.set_team_title(${q(admin)}, 'coach')`), /your own login/);
    assert.throws(() => as(admin, `select public.set_team_title(${q(admin2)}, 'therapist')`), /Only a coach or therapist login/);
    assert.throws(() => as(admin, `select public.set_team_title(${q(avery)}, 'therapist')`), /Only a coach or therapist login/);
    assert.throws(() => as(admin, `select public.set_team_title(${q(coach)}, 'guide')`), /Coach or a Therapist/);
    assert.throws(() => as(admin, `select public.set_team_title(${q(coach)}, 'therapist')`, "aal1"));
    assert.equal(as(admin, `select public.team_title_of(${q(therapist)})`), "therapist", "nothing changed");
  });

  test("a message about a client emails its other readers once, never the writer, never the client", () => {
    psql("delete from public.email_outbox");
    const conv = aboutClient(therapist, averyClient, "Rest and recovery came up several times.");
    assert.deepEqual(alerts(), ["coach@example.com", "justin@example.com", "mike@pinnaclepsychedelicleaders.com"]);
    const row = psqlJson<Record<string, string | null>>(
      "select row_to_json(x) from (select conversation_id, client_id, assignment_id, client_name, to_name from public.email_outbox where to_email = 'coach@example.com') x",
    );
    assert.deepEqual(row, { conversation_id: conv, client_id: averyClient, assignment_id: null, client_name: "Avery Fairbrook (fake)", to_name: "Casey Coach (fake)" });
    // A second message before they look: no second email.
    aboutClient(therapist, averyClient, "And sleep, too.");
    assert.equal(alerts().length, 3);
    // Casey reads it and answers; the next message emails Casey again, but not Sasha who already has one waiting.
    as(coach, `select public.mark_conversation_read(${q(conv)})`);
    aboutClient(coach, averyClient, "Thank you.");
    assert.deepEqual(alerts(), ["coach@example.com", "justin@example.com", "mike@pinnaclepsychedelicleaders.com", "therapist@example.com"]);
    aboutClient(admin, averyClient, "Shall we look at it together?");
    assert.deepEqual(
      alerts(),
      ["coach@example.com", "coach@example.com", "justin@example.com", "mike@pinnaclepsychedelicleaders.com", "therapist@example.com"],
      "Casey had read everything, so Casey hears again",
    );
    assert.ok(!alerts().includes("other.coach@example.com"));
    assert.ok(!alerts().includes("avery@example.com"));
  });

  test("a private message emails only the other person", () => {
    psql("delete from public.email_outbox");
    direct(coach, otherCoach, "Have you a moment this week?");
    assert.deepEqual(alerts(), ["other.coach@example.com"]);
    assert.throws(() => psql("insert into public.email_outbox (kind, to_email, to_name, client_name) values ('message', 'x@example.com', 'X', '')"), /check constraint/, "a message alert always names its conversation");
  });

  test("the unread count counts conversations, each person their own", () => {
    psql("delete from public.conversation_reads");
    const before = unread(otherCoach);
    assert.ok(before >= 1);
    const conv = psql(`select id from public.conversations where client_id is null and ${q(otherCoach)} in (member_a, member_b)`);
    as(otherCoach, `select public.mark_conversation_read(${q(conv)})`);
    assert.equal(unread(otherCoach), before - 1);
    assert.equal(unread(coach), 1, "Avery’s conversation; the private one Casey wrote in is read for Casey");
    assert.equal(client(avery, "select public.unread_conversations()"), "0", "a client has no team conversations");
  });

  test("a client with a login always keeps an email address; only Admins look up logins", () => {
    as(admin, `select public.update_client_details(${q(averyClient)}, 'Avery Fairbrook (fake)', 'avery@example.com', null)`);
    assert.throws(
      () => as(admin, `select public.update_client_details(${q(averyClient)}, 'Avery Fairbrook (fake)', '', null)`),
      /has a login, so they need an email address/,
    );
    assert.equal(as(admin, `select email from public.client_login(${q(averyClient)})`), "avery@example.com");
    assert.equal(as(admin, `select user_id from public.client_login(${q(averyClient)})`), avery);
    assert.equal(as(coach, `select count(*) from public.client_login(${q(averyClient)})`), "0");
    assert.equal(as(admin, `select public.email_has_other_login('COACH@example.com', ${q(avery)})`), "t");
    assert.equal(as(admin, `select public.email_has_other_login('avery@example.com', ${q(avery)})`), "f");
    assert.equal(as(coach, `select public.email_has_other_login('coach@example.com', ${q(avery)})`), "f", "a coach learns nothing");
    // A client without a login may have no email.
    as(admin, `select public.update_client_details(${q(jordanClient)}, (select display_name from public.clients where id = ${q(jordanClient)}), '', null)`);
  });

  test("note templates: the team reads them, Admins add and retire them, and a note can come from one", () => {
    const id = as(admin, "insert into public.note_templates (name, outline, created_by) values ('Session note', 'Focus:\nNext steps:', auth.uid()) returning id");
    assert.throws(() => as(coach, "insert into public.note_templates (name, created_by) values ('Mine', auth.uid())"), /row-level security|permission denied/);
    assert.throws(() => as(admin, "insert into public.note_templates (name, created_by) values ('Theirs', " + q(coach) + ")"), /row-level security/);
    assert.equal(as(coach, "select name from public.note_templates"), "Session note");
    assert.equal(n(client(avery, "select count(*) from public.note_templates")), 0);
    const noteId = as(coach, `select public.add_client_note(${q(averyClient)}, 'Session 2', 'Focus: rest', ${q(id)})`);
    assert.equal(psql(`select template_id from public.client_notes where id = ${q(noteId)}`), id);
    as(coach, `select public.add_client_note(${q(averyClient)}, 'Free note', 'No template')`);
    as(admin2, `update public.note_templates set retired_at = now() where id = ${q(id)}`);
    as(coach, `update public.note_templates set name = 'Changed' where id = ${q(id)}`);
    assert.equal(psql(`select name from public.note_templates where id = ${q(id)}`), "Session note", "a coach changes nothing");
  });
});
