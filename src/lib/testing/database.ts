// Helpers for the database tests. They run only when PINNACLE_TEST_DATABASE_URL
// points at an empty, throwaway Postgres database: each test file wipes the
// public schema and applies every migration in supabase/migrations/ afresh.

import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";

export const databaseUrl = process.env.PINNACLE_TEST_DATABASE_URL;
export const skipDatabase = !databaseUrl && "PINNACLE_TEST_DATABASE_URL not set";

/** Runs SQL and returns the plain-text result (one value per line). */
export function psql(sql: string): string {
  return execFileSync("psql", [databaseUrl!, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-c", sql], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** Runs a query that returns one JSON value, and parses it. */
export function psqlJson<T>(sql: string): T {
  return JSON.parse(psql(sql)) as T;
}

/**
 * Starts from an empty public schema and applies every migration in order,
 * each in one transaction, as Supabase does. Supabase's built-in roles
 * (anon, authenticated, service_role) are created first if missing, so a plain
 * Postgres behaves like Supabase for grants.
 */
export function applyAllMigrations(): void {
  psql(`do $$ begin
    if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  end $$;`);
  psql("drop schema public cascade; create schema public; grant usage on schema public to anon, authenticated, service_role;");
  const dir = new URL("../../../supabase/migrations/", import.meta.url);
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    execFileSync("psql", [databaseUrl!, "-X", "-q", "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", new URL(name, dir).pathname], {
      stdio: ["ignore", "pipe", "pipe"],
    });
  }
}
