// Database tests for client details (name, email, phone): who may see and
// change them, the history of every change, and renaming a client.
// Run with PINNACLE_TEST_DATABASE_URL set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { applyAllMigrations, createLogin, psql, psqlAs, skipDatabase } from "../testing/database.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;

describe("client details", { skip: skipDatabase }, () => {
  let mike: string, coach: string, avery: string, averyClient: string, jordanClient: string;
  const as = (user: string, sql: string, aal: "aal1" | "aal2" = "aal2") => psqlAs(user, sql, aal);
  const update = (user: string, client: string, name: string, email: string, phone: string, aal: "aal1" | "aal2" = "aal2") =>
    as(user, `select public.update_client_details(${q(client)}, ${q(name)}, ${q(email)}, ${q(phone)})`, aal);

  before(() => {
    applyAllMigrations();
    averyClient = psql("select id from public.clients where display_name like 'Avery%'");
    jordanClient = psql("select id from public.clients where display_name like 'Jordan%'");
    psql(`insert into public.account_invites (email, role, display_name, client_id) values
      ('coach@example.com', 'coach', 'Casey Coach (fake)', null),
      ('avery@example.com', 'client', 'Avery Fairbrook (fake)', ${q(averyClient)})`);
    mike = createLogin("mike@pinnaclepsychedelicleaders.com");
    coach = createLogin("coach@example.com");
    avery = createLogin("avery@example.com");
    as(mike, `insert into public.coach_clients (coach_user_id, client_id, assigned_by) values (${q(coach)}, ${q(averyClient)}, ${q(mike)})`);
  });

  test("an Admin enters details; each change is recorded with what it replaced", () => {
    update(mike, averyClient, "Avery Fairbrook (fake)", " Avery@Example.com ", "+1 604 555 0100");
    assert.equal(psql(`select email || '|' || phone from public.client_details where client_id = ${q(averyClient)}`), "avery@example.com|+1 604 555 0100");

    update(mike, averyClient, "Avery Fairbrook (fake)", "avery@example.com", "");
    assert.equal(psql(`select coalesce(phone, 'none') from public.client_details where client_id = ${q(averyClient)}`), "none");

    const history = as(
      mike,
      `select field || ':' || coalesce(old_value, '-') || '>' || coalesce(new_value, '-') || ':' || source || ':' || changed_by_name
       from public.client_detail_changes where client_id = ${q(averyClient)} order by id`,
    ).split("\n");
    assert.deepEqual(history, [
      "email:->avery@example.com:manual:Mike Ljubsa",
      "phone:->+1 604 555 0100:manual:Mike Ljubsa",
      "phone:+1 604 555 0100>-:manual:Mike Ljubsa",
    ]);
  });

  test("renaming a client renames their login too, and is recorded", () => {
    update(mike, averyClient, "Avery Fairbrook-Lane (fake)", "avery@example.com", "");
    assert.equal(psql(`select display_name from public.clients where id = ${q(averyClient)}`), "Avery Fairbrook-Lane (fake)");
    assert.equal(psql(`select display_name from public.app_users where user_id = ${q(avery)}`), "Avery Fairbrook-Lane (fake)");
    assert.equal(
      psql(`select old_value || '>' || new_value from public.client_detail_changes where client_id = ${q(averyClient)} and field = 'name'`),
      "Avery Fairbrook (fake)>Avery Fairbrook-Lane (fake)",
    );
    // Saving with nothing changed records nothing.
    const before = psql("select count(*) from public.client_detail_changes");
    update(mike, averyClient, "Avery Fairbrook-Lane (fake)", "avery@example.com", "");
    assert.equal(psql("select count(*) from public.client_detail_changes"), before);
  });

  test("wrong entries are refused with a plain message", () => {
    assert.throws(() => update(mike, averyClient, "  ", "", ""), /give the client.s name/);
    assert.throws(() => update(mike, averyClient, "Avery", "not-an-email", ""), /email address does not look right/);
    assert.throws(() => update(mike, averyClient, "Avery", "", "call me"), /phone number in digits/);
    assert.throws(() => update(mike, "00000000-0000-0000-0000-000000000000", "X", "", ""), /no such client/);
  });

  test("only Admins change details; coaches see their own clients' details, not the history", () => {
    assert.throws(() => update(coach, averyClient, "X", "", ""), /Only an Admin/);
    assert.throws(() => update(avery, averyClient, "X", "", "", "aal1"), /Only an Admin/);
    assert.throws(() => update(mike, averyClient, "X", "", "", "aal1"), /Only an Admin/);
    assert.throws(() => as(mike, `update public.client_details set phone = '123456' where client_id = ${q(averyClient)}`), /permission denied/);
    assert.throws(() => as(mike, `delete from public.client_detail_changes`), /permission denied/);

    update(mike, jordanClient, "Jordan Ashcombe (fake)", "jordan@example.com", "");
    assert.equal(as(coach, "select count(*) from public.client_details"), "1"); // Avery only
    assert.equal(as(coach, `select email from public.client_details`), "avery@example.com");
    assert.equal(as(coach, "select count(*) from public.client_detail_changes"), "0");
    assert.equal(as(avery, "select count(*) from public.client_details", "aal1"), "0");
  });

  test("deleting a client made by mistake takes its details and history with it", () => {
    const mistake = psql("insert into public.clients (display_name) values ('Mistake (fake)') returning id").split("\n")[0];
    update(mike, mistake, "Mistake (fake)", "mistake@example.com", "");
    as(mike, `select public.delete_empty_client(${q(mistake)})`);
    assert.equal(psql(`select count(*) from public.client_details where client_id = ${q(mistake)}`), "0");
    assert.equal(psql(`select count(*) from public.client_detail_changes where client_id = ${q(mistake)}`), "0");
  });
});
