// Database tests for the builders (build step 8): question set drafts,
// narrative library drafts and publishing, and domain names. Each test signs
// in as a person (see psqlAs) and checks what the database itself allows.
// Run with PINNACLE_TEST_DATABASE_URL set (see src/lib/testing/database.ts).

import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { applyAllMigrations, createLogin, psql, psqlAs, skipDatabase } from "../testing/database.ts";

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const n = (text: string) => Number(text);
const first = (text: string) => text.split("\n")[0];

describe("builders: questions, narratives and domains", { skip: skipDatabase }, () => {
  let admin: string, coach: string, avery: string;
  let setV1: string, draft: string, lib17: string, libDraft: string;
  const as = (user: string, sql: string, aal: "aal1" | "aal2" = "aal2") => psqlAs(user, sql, aal);
  const codesInOrder = (set: string) => psql(`select string_agg(code, ',' order by position) from public.questions where question_set_id = ${q(set)}`);

  before(() => {
    applyAllMigrations();
    const averyClient = psql("select id from public.clients where display_name like 'Avery%'");
    psql(`insert into public.account_invites (email, role, display_name, client_id) values
      ('coach@example.com', 'coach', 'Casey Coach (fake)', null),
      ('avery@example.com', 'client', 'Avery Fairbrook (fake)', ${q(averyClient)})`);
    admin = createLogin("mike@pinnaclepsychedelicleaders.com");
    coach = createLogin("coach@example.com");
    avery = createLogin("avery@example.com");
    setV1 = psql("select id from public.question_sets where version = 1");
    lib17 = psql("select id from public.narrative_libraries where version = '17.0'");
  });

  test("version 1 is locked because it has been sent, and 17.0 is the published library in use", () => {
    assert.equal(psql(`select locked_at is not null from public.question_sets where id = ${q(setV1)}`), "t");
    assert.equal(psql(`select published_at is not null from public.narrative_libraries where id = ${q(lib17)}`), "t");
    assert.equal(psql("select narrative_library_id from public.content_settings"), lib17);
  });

  test("only an Admin who has passed two-factor login makes a draft", () => {
    assert.throws(() => as(coach, `select public.create_question_set_draft(${q(setV1)})`), /Only an Admin/);
    assert.throws(() => as(admin, `select public.create_question_set_draft(${q(setV1)})`, "aal1"), /Only an Admin/);
    assert.throws(() => psqlAs(avery, `select public.create_question_set_draft(${q(setV1)})`, "aal1"), /Only an Admin/);
    draft = first(as(admin, `select public.create_question_set_draft(${q(setV1)})`));
    assert.equal(psql(`select version || ',' || (locked_at is null) || ',' || (based_on = ${q(setV1)}) from public.question_sets where id = ${q(draft)}`), "2,true,true");
    assert.equal(codesInOrder(draft), codesInOrder(setV1), "the draft is an exact copy");
    assert.equal(psql(`select created_by from public.question_sets where id = ${q(draft)}`), admin);
  });

  test("drafts are hidden from coaches and clients", () => {
    assert.equal(n(as(coach, `select count(*) from public.question_sets where id = ${q(draft)}`)), 0);
    assert.equal(n(as(coach, `select count(*) from public.questions where question_set_id = ${q(draft)}`)), 0);
    assert.equal(n(psqlAs(avery, `select count(*) from public.questions where question_set_id = ${q(draft)}`, "aal1")), 0);
    assert.equal(n(psqlAs(avery, `select count(*) from public.questions where question_set_id = ${q(setV1)}`, "aal1")), 70);
    assert.equal(n(as(admin, `select count(*) from public.questions where question_set_id = ${q(draft)}`)), 70);
  });

  test("an Admin edits a draft's wording, domain and reverse scoring; nobody edits a locked set", () => {
    as(admin, `update public.questions set text = 'I listen closely before I decide.', reverse_scored = true where question_set_id = ${q(draft)} and code = 'q01'`);
    assert.equal(psql(`select text || '|' || reverse_scored from public.questions where question_set_id = ${q(draft)} and code = 'q01'`), "I listen closely before I decide.|true");
    assert.throws(() => as(admin, `update public.questions set text = 'changed' where question_set_id = ${q(setV1)} and code = 'q01'`), /locked/);
    // A coach's update matches no rows (row-level security), so nothing changes.
    as(coach, `update public.questions set text = 'coach edit' where question_set_id = ${q(draft)} and code = 'q02'`);
    assert.notEqual(psql(`select text from public.questions where question_set_id = ${q(draft)} and code = 'q02'`), "coach edit");
    assert.throws(() => as(admin, `update public.questions set code = 'q99' where question_set_id = ${q(draft)} and code = 'q02'`), /permission denied/);
    assert.throws(() => as(admin, `update public.questions set text = '  ' where question_set_id = ${q(draft)} and code = 'q02'`), /check constraint/);
  });

  test("adding a question puts it at the end of its domain with a new code; removing closes the gap", () => {
    const before = codesInOrder(draft).split(",");
    const lastOpenness = psql(`select max(position) from public.questions where question_set_id = ${q(draft)} and domain_id = 'openness'`);
    const added = first(as(admin, `select public.add_question(${q(draft)}, 'openness', '  is curious about how things work?  ')`));
    assert.equal(psql(`select code || '|' || position || '|' || text from public.questions where id = ${q(added)}`), `q71|${n(lastOpenness) + 1}|is curious about how things work?`);
    assert.equal(n(psql(`select count(*) from public.questions where question_set_id = ${q(draft)}`)), 71);
    assert.equal(psql(`select string_agg(position::text, ',' order by position) from public.questions where question_set_id = ${q(draft)}`), Array.from({ length: 71 }, (_, i) => i + 1).join(","));
    as(admin, `select public.remove_question(${q(added)})`);
    assert.deepEqual(codesInOrder(draft).split(","), before);
    assert.throws(() => as(admin, `select public.add_question(${q(setV1)}, 'openness', 'x')`), /locked/);
    assert.throws(() => as(admin, `select public.remove_question((select id from public.questions where question_set_id = ${q(setV1)} and code = 'q01'))`), /locked/);
    assert.throws(() => as(coach, `select public.add_question(${q(draft)}, 'openness', 'x')`), /Only an Admin/);
    // A removed code is never reused, even in a later version.
    const again = first(as(admin, `select public.add_question(${q(draft)}, 'openness', 'is curious?')`));
    assert.equal(psql(`select code from public.questions where id = ${q(again)}`), "q71");
    as(admin, `select public.remove_question(${q(again)})`);
  });

  test("moving a question swaps it with its neighbour in the same section, and stops at the ends", () => {
    const order = () => codesInOrder(draft).split(",");
    const start = order();
    const second = psql(`select id from public.questions where question_set_id = ${q(draft)} and code = ${q(start[1])}`);
    as(admin, `select public.move_question(${q(second)}, -1)`);
    assert.deepEqual(order().slice(0, 2), [start[1], start[0]]);
    as(admin, `select public.move_question(${q(second)}, -1)`); // already first: nothing happens
    assert.deepEqual(order().slice(0, 2), [start[1], start[0]]);
    as(admin, `select public.move_question(${q(second)}, 1)`);
    assert.deepEqual(order(), start);
    // The last question of a section never jumps into the next section.
    const lastOuter = psql(`select q.id from public.questions q join public.domains d on d.id = q.domain_id
      where q.question_set_id = ${q(draft)} and d.section_id = 'outer-leadership' order by q.position desc limit 1`);
    as(admin, `select public.move_question(${q(lastOuter)}, 1)`);
    assert.deepEqual(order(), start);
  });

  test("a set goes live when an Admin makes it live, only if every domain has a question; drafts cannot be used", () => {
    const emptyDomain = psql(`select string_agg(id::text, ',') from public.questions where question_set_id = ${q(draft)} and domain_id = 'openness'`).split(",");
    for (const id of emptyDomain) as(admin, `select public.remove_question(${q(id)})`);
    const cohort = psql("select id from public.cohorts limit 1");
    assert.throws(
      () => as(admin, `insert into public.campaigns (cohort_id, kind, question_set_id, created_by) values (${q(cohort)}, 'pre', ${q(draft)}, ${q(admin)})`),
      /still a draft/,
    );
    assert.throws(() => as(admin, `select public.publish_question_set(${q(draft)})`), /have no questions: Openness/);
    as(admin, `select public.add_question(${q(draft)}, 'openness', 'is always full of new ideas?')`);
    as(admin, `select public.publish_question_set(${q(draft)})`);
    assert.equal(psql(`select locked_at is not null from public.question_sets where id = ${q(draft)}`), "t");
    as(admin, `insert into public.campaigns (cohort_id, kind, question_set_id, created_by) values (${q(cohort)}, 'pre', ${q(draft)}, ${q(admin)})`);
    assert.throws(() => as(admin, `select public.delete_question_set_draft(${q(draft)})`), /locked/);
  });

  test("an unwanted draft can be deleted", () => {
    const spare = first(as(admin, `select public.create_question_set_draft(${q(setV1)})`));
    as(admin, `select public.delete_question_set_draft(${q(spare)})`);
    assert.equal(n(psql(`select count(*) from public.question_sets where id = ${q(spare)}`)), 0);
    assert.equal(n(psql(`select count(*) from public.questions where question_set_id = ${q(spare)}`)), 0);
  });

  test("a narrative library draft is a copy with a new version label, hidden from coaches", () => {
    assert.throws(() => as(coach, `select public.create_narrative_library_draft(${q(lib17)}, '17.1')`), /Only an Admin/);
    assert.throws(() => as(admin, `select public.create_narrative_library_draft(${q(lib17)}, '17.0')`), /already exists/);
    assert.throws(() => as(admin, `select public.create_narrative_library_draft(${q(lib17)}, '<b>')`), /version label/);
    libDraft = first(as(admin, `select public.create_narrative_library_draft(${q(lib17)}, '17.1')`));
    assert.equal(n(psql(`select count(*) from public.narratives where library_id = ${q(libDraft)}`)), 85);
    assert.equal(n(as(coach, `select count(*) from public.narratives where library_id = ${q(libDraft)}`)), 0);
    assert.equal(n(as(coach, `select count(*) from public.narratives where library_id = ${q(lib17)}`)), 85);
  });

  test("an Admin edits draft narratives; a published library keeps its shape", () => {
    as(admin, `update public.narratives set body = 'A new paragraph.' where library_id = ${q(libDraft)} and domain_id = 'openness' and score_range = 3`);
    assert.equal(psql(`select body from public.narratives where library_id = ${q(libDraft)} and domain_id = 'openness' and score_range = 3`), "A new paragraph.");
    assert.throws(() => psql(`delete from public.narratives where library_id = ${q(lib17)}`), /published/);
    assert.throws(() => psql(`update public.narrative_libraries set version = '99' where id = ${q(lib17)}`), /published/);
    assert.throws(() => as(admin, `update public.narratives set body = '' where library_id = ${q(libDraft)} and domain_id = 'openness' and score_range = 3`), /check constraint/);
    assert.throws(() => as(admin, `update public.narratives set score_range = 4 where library_id = ${q(libDraft)} and domain_id = 'openness' and score_range = 3`), /permission denied/);
  });

  test("an Admin edits any narrative at any time, and every change is recorded (Mike, 3 Dec 2026)", () => {
    const where = `library_id = ${q(lib17)} and domain_id = 'openness' and score_range = 2`;
    const before = psql(`select body from public.narratives where ${where}`);
    assert.equal(as(coach, `update public.narratives set body = 'x' where ${where} returning 1`), "");
    assert.equal(as(admin, `update public.narratives set body = 'x' where ${where} returning 1`, "aal1"), "");
    as(admin, `update public.narratives set body = 'Edited in place.' where ${where}`);
    assert.equal(psql(`select body from public.narratives where ${where}`), "Edited in place.");
    assert.equal(
      psql(`select previous_body = ${q(before)} and changed_by_name is not null from public.narrative_changes where ${where}`),
      "t",
    );
    assert.equal(as(coach, "select count(*) from public.narrative_changes"), "0");
    assert.throws(() => as(admin, "delete from public.narrative_changes"), /permission denied/);
    assert.throws(() => as(admin, `update public.narratives set score_range = 4 where ${where}`), /permission denied/);
    assert.throws(() => psql(`insert into public.narratives (library_id, domain_id, score_range, body) values (${q(lib17)}, 'openness', 2, 'x')`), /published|duplicate/);
    psql(`update public.narratives set body = ${q(before)} where ${where}`);
  });

  test("a draft is never used for reports; publishing locks it and puts it into use; Admins can switch back", () => {
    assert.throws(() => as(admin, `select public.use_narrative_library(${q(libDraft)})`), /Only a published/);
    assert.throws(() => as(coach, `select public.publish_narrative_library(${q(libDraft)})`), /Only an Admin/);
    // An incomplete draft is refused.
    psql(`alter table public.narratives disable trigger narratives_lock; delete from public.narratives where library_id = ${q(libDraft)} and domain_id = 'openness' and score_range = 5; alter table public.narratives enable trigger narratives_lock`);
    assert.throws(() => as(admin, `select public.publish_narrative_library(${q(libDraft)})`), /84 of 85/);
    psql(`insert into public.narratives (library_id, domain_id, score_range, body) select ${q(libDraft)}, domain_id, score_range, body from public.narratives where library_id = ${q(lib17)} and domain_id = 'openness' and score_range = 5`);
    as(admin, `select public.publish_narrative_library(${q(libDraft)})`);
    assert.equal(psql("select narrative_library_id from public.content_settings"), libDraft);
    assert.equal(psql("select changed_by from public.content_settings"), admin);
    assert.throws(() => as(admin, `select public.delete_narrative_library_draft(${q(libDraft)})`), /published/);
    as(admin, `select public.use_narrative_library(${q(lib17)})`);
    assert.equal(psql("select narrative_library_id from public.content_settings"), lib17);
    assert.throws(() => as(coach, `select public.use_narrative_library(${q(libDraft)})`), /Only an Admin/);
    assert.throws(() => as(coach, "update public.content_settings set narrative_library_id = narrative_library_id"), /permission denied/);
  });

  test("an Admin renames a domain; nobody else can, and names stay short and unique", () => {
    as(admin, "update public.domains set name = 'Openness to Experience' where id = 'openness'");
    assert.equal(psql("select name from public.domains where id = 'openness'"), "Openness to Experience");
    as(coach, "update public.domains set name = 'Coach edit' where id = 'openness'");
    assert.equal(psql("select name from public.domains where id = 'openness'"), "Openness to Experience");
    assert.throws(() => as(admin, "update public.domains set high_score_is_healthy = false where id = 'openness'"), /permission denied/);
    assert.throws(() => as(admin, "update public.domains set section_id = 'attachment' where id = 'openness'"), /permission denied/);
    assert.throws(() => as(admin, `update public.domains set name = ${q("x".repeat(41))} where id = 'openness'`), /check constraint/);
    assert.throws(() => as(admin, "update public.domains set name = 'Neuroticism' where id = 'openness'"), /duplicate key/);
    as(admin, "update public.domains set name = 'Openness' where id = 'openness'");
  });
});
