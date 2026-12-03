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
 * A small stand-in for Supabase's auth schema: the logins table, the
 * two-factor table, and the auth.uid() and auth.jwt() functions, which read
 * the signed-in person's token from the request.jwt.claims setting exactly as
 * Supabase does, plus the sessions table and the login columns the team
 * management functions use. Recreated empty for every test file.
 */
function createAuthStandIn(): void {
  psql(`drop schema if exists auth cascade; create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz default now(),
      invited_at timestamptz, last_sign_in_at timestamptz, banned_until timestamptz);
    create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade, status text not null);
    create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade);
    create function auth.jwt() returns jsonb language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;`);
}

/** Creates a login (as Supabase Auth would) and returns its id. */
export function createLogin(email: string): string {
  return psql(`insert into auth.users (email) values ('${email.replace(/'/g, "''")}') returning id`).split("\n")[0];
}

/**
 * Runs SQL as a signed-in person, the way Supabase runs every request from
 * the app: as the authenticated role, with the person's token claims set.
 * aal is "aal2" once they have passed two-factor login, otherwise "aal1".
 */
export function psqlAs(userId: string, sql: string, aal: "aal1" | "aal2" = "aal2"): string {
  // Each person has one session, whose id is their own id; signing in again
  // (here, the next call) starts it again if it was ended.
  const claims = JSON.stringify({ sub: userId, role: "authenticated", aal, session_id: userId }).replace(/'/g, "''");
  const session = `insert into auth.sessions (id, user_id) select '${userId}', '${userId}' where exists (select 1 from auth.users where id = '${userId}') on conflict do nothing;`;
  return psql(`${session} set role authenticated; set request.jwt.claims = '${claims}'; ${sql}`);
}

/**
 * Runs SQL the way a request made with the server's secret key runs: as the
 * service_role, with no signed-in person.
 */
export function psqlAsSecretKey(sql: string): string {
  return psql(`set role service_role; set request.jwt.claims = '{"role":"service_role"}'; ${sql}`);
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
  createAuthStandIn();
  const dir = new URL("../../../supabase/migrations/", import.meta.url);
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    execFileSync("psql", [databaseUrl!, "-X", "-q", "-v", "ON_ERROR_STOP=1", "--single-transaction", "-f", new URL(name, dir).pathname], {
      stdio: ["ignore", "pipe", "pipe"],
    });
  }
}
