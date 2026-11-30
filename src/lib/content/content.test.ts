// Tests for loading content into the database. Run with: npm test
//
// The database tests run only when PINNACLE_TEST_DATABASE_URL points at an
// empty, throwaway Postgres database (they create and drop tables in it).
// They apply every migration in supabase/migrations/ and check the result.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";

import questionFile from "../../../content/questions-current.json" with { type: "json" };
import narrativeFile from "../../../content/narratives-v17.json" with { type: "json" };
import { narrativeFor, type NarrativeLibrary, type ScoreRange } from "../scoring/index.ts";
import {
  buildContentMigration,
  checkContent,
  slug,
  sqlText,
  type NarrativeFile,
  type QuestionFile,
} from "./migration.ts";
import { CONTENT_MIGRATION_PATH } from "./paths.ts";

const questions = questionFile as QuestionFile;
const narratives = narrativeFile as NarrativeFile;
const repoFile = (path: string) => new URL(`../../../${path}`, import.meta.url);

/** A deep copy we can break on purpose. */
const copy = <T>(value: T): T => structuredClone(value);

describe("content migration file", () => {
  test("matches the content files exactly (regenerate with npm run content:migration)", () => {
    const onDisk = readFileSync(repoFile(CONTENT_MIGRATION_PATH), "utf8");
    assert.equal(onDisk, buildContentMigration(questions, narratives));
  });

  test("the content files themselves pass every check", () => {
    assert.doesNotThrow(() => checkContent(questions, narratives));
  });
});

describe("content checks catch mistakes before they reach the database", () => {
  test("a blank narrative", () => {
    const bad = copy(narratives);
    bad.narratives["neuroticism"][2] = "   ";
    assert.throws(() => checkContent(questions, bad), /blank narrative for score range 3/);
  });

  test("a domain with four narratives instead of five", () => {
    const bad = copy(narratives);
    bad.narratives["openness"].pop();
    assert.throws(() => checkContent(questions, bad), /exactly 5 narratives/);
  });

  test("a question in an unknown domain", () => {
    const bad = copy(questions);
    bad.questions[0].domain = "breakthrough-thinking";
    assert.throws(() => checkContent(bad, narratives), /unknown domain/);
  });

  test("a question whose section disagrees with its domain", () => {
    const bad = copy(questions);
    bad.questions[0].section = "Inner Leadership";
    assert.throws(() => checkContent(bad, narratives), /its domain is in/);
  });

  test("a question listed twice", () => {
    const bad = copy(questions);
    bad.questions.push(copy(bad.questions[0]));
    assert.throws(() => checkContent(bad, narratives), /listed twice/);
  });

  test("a domain with no questions", () => {
    const bad = copy(questions);
    bad.questions = bad.questions.filter((q) => q.domain !== "self-esteem");
    assert.throws(() => checkContent(bad, narratives), /"self-esteem" has no questions/);
  });
});

describe("SQL text", () => {
  test("doubles single quotes so text cannot break out of its value", () => {
    assert.equal(sqlText("leader's"), "'leader''s'");
    assert.equal(sqlText("'); drop table narratives; --"), "'''); drop table narratives; --'");
  });

  test("ids are lower-case and hyphenated", () => {
    assert.equal(slug("Psychological Health"), "psychological-health");
    assert.equal(slug("Outer Leadership"), "outer-leadership");
  });
});

const databaseUrl = process.env.PINNACLE_TEST_DATABASE_URL;

describe("database (applies every migration to a throwaway database)", { skip: !databaseUrl && "PINNACLE_TEST_DATABASE_URL not set" }, () => {
  const psql = (sql: string): string =>
    execFileSync("psql", [databaseUrl!, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", sql], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();

  test("all migrations apply cleanly, in order, each in one transaction", () => {
    psql("drop schema public cascade; create schema public;");
    const dir = repoFile("supabase/migrations/");
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      execFileSync("psql", [databaseUrl!, "-X", "-q", "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", new URL(name, dir).pathname], {
        stdio: ["ignore", "pipe", "pipe"],
      });
    }
    assert.equal(psql("select to_regclass('public.deploy_check') is null"), "t");
  });

  test("4 sections, 17 domains, 70 questions, 85 narratives", () => {
    assert.equal(psql("select count(*) from public.sections"), "4");
    assert.equal(psql("select count(*) from public.domains"), "17");
    assert.equal(psql("select count(*) from public.questions"), "70");
    assert.equal(psql("select count(*) from public.narratives"), "85");
  });

  test("every stored narrative is the one the scoring engine picks for that domain and score range", () => {
    const rows = JSON.parse(
      psql("select json_agg(json_build_object('d', domain_id, 'r', score_range, 'b', body)) from public.narratives"),
    ) as { d: string; r: ScoreRange; b: string }[];
    const library = narratives.narratives as NarrativeLibrary;
    for (const row of rows) assert.equal(row.b, narrativeFor(library, row.d, row.r), `${row.d} range ${row.r}`);
  });

  test("every stored question matches the file, text and order included", () => {
    const rows = JSON.parse(
      psql("select json_agg(json_build_object('id', code, 'domain', domain_id, 'text', text, 'reverse_scored', reverse_scored) order by position) from public.questions"),
    );
    assert.deepEqual(
      rows,
      questions.questions.map(({ id, domain, text, reverse_scored }) => ({ id, domain, text, reverse_scored })),
    );
  });

  test("Neuroticism is the only domain where a high score is one to watch", () => {
    assert.equal(psql("select string_agg(id, ',') from public.domains where not high_score_is_healthy"), "neuroticism");
  });

  test("the database refuses a sixth score range or a blank narrative", () => {
    assert.throws(() => psql("insert into public.narratives select library_id, 'openness', 6, 'x' from public.narratives limit 1"));
    assert.throws(() => psql("update public.narratives set body = '  ' where domain_id = 'openness' and score_range = 1"));
  });

  test("row-level security is on for every content table", () => {
    assert.equal(
      psql("select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity"),
      "0",
    );
  });

  test("a locked question set cannot be changed, added to, or unlocked", () => {
    psql("update public.question_sets set locked_at = now()");
    assert.throws(() => psql("update public.questions set text = 'changed' where code = 'q01'"), /locked/);
    assert.throws(() => psql("delete from public.questions where code = 'q01'"), /locked/);
    assert.throws(() => psql("insert into public.questions (question_set_id, code, domain_id, position, text) select id, 'q99', 'openness', 99, 'new' from public.question_sets"), /locked/);
    assert.throws(() => psql("update public.question_sets set locked_at = null"), /locked/);
    assert.equal(psql("select text from public.questions where code = 'q01'"), questions.questions[0].text);
  });
});
