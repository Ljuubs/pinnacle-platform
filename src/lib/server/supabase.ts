// The app's connections to Supabase. Server only.
//
// Two connections, for two different jobs:
//
//  - userDatabase(): acts as the signed-in person. It sends their login
//    token (kept in a cookie) with every request, so the database's access
//    rules decide what they may see and do. Every read and write of
//    assessment data goes through this. It uses the publishable key, which
//    is not secret.
//
//  - loginAdmin(): uses Supabase's secret key, and is used for one thing
//    only: creating logins and their one-time email links, after the app
//    has checked the caller is an Admin. The database gives the secret key
//    no rights on any table; the one exception is selfServiceReset() below,
//    which may run the two database functions behind "Forgotten your
//    password?" and the invitation check, and nothing else.
//
// The values live in Netlify's environment variables (and .env.local for
// local work), never in git. `server-only` makes the build fail if browser
// code ever imports this file.

import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { connection } from "next/server";

import {
  cleanSecretKey,
  describeSecretKey,
  looksLikePublishableKey,
  looksLikeSecretKey,
} from "../settings/secret-key.ts";

export class MissingSettingError extends Error {
  name = "MissingSettingError";
}

type SettingName = "SUPABASE_URL" | "SUPABASE_PUBLISHABLE_KEY" | "SUPABASE_SECRET_KEY";

function setting(name: SettingName): string {
  const value = process.env[name]?.trim();
  if (!value) throw new MissingSettingError(`The ${name} setting is missing. See docs/HANDOVER.md, "Settings".`);
  return value;
}

/** The project address and publishable key, which the sign-in page also hands to the browser. */
export function publicSettings(): { url: string; publishableKey: string } {
  const publishableKey = setting("SUPABASE_PUBLISHABLE_KEY").replace(/\s+/g, "");
  if (!looksLikePublishableKey(publishableKey)) {
    throw new MissingSettingError(
      "SUPABASE_PUBLISHABLE_KEY should be a Supabase publishable key (sb_publishable_ then letters and digits).",
    );
  }
  return { url: setting("SUPABASE_URL"), publishableKey };
}

/** A connection that acts as the signed-in person (or as nobody, if no one is signed in). */
export async function userDatabase(): Promise<SupabaseClient> {
  // Wait for the real request first: that marks every caller as
  // per-request, so no page is ever built ahead of time (where there is no
  // one signed in), and login checks may use the clock.
  await connection();
  const store = await cookies();
  const { url, publishableKey } = publicSettings();
  return createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        // Pages cannot set cookies; the proxy (src/proxy.ts) refreshes the
        // login on every request instead, so this only matters in actions.
        try {
          for (const { name, value, options } of toSet) store.set(name, value, options);
        } catch {
          // Called from a page: safe to ignore, as above.
        }
      },
    },
  });
}

let admin: SupabaseClient | undefined;

/**
 * The secret-key connection, for creating logins and login links only.
 * Callers must check that the signed-in person is an Admin first (see
 * accounts.ts), except for a self-service password reset.
 */
export function loginAdmin(): SupabaseClient["auth"]["admin"] {
  return secretKeyClient().auth.admin;
}

/**
 * The two database functions a signed-out visitor's password-reset request
 * runs, with the secret key (the database allows it these and nothing else;
 * see the team management migration).
 */
export function selfServiceReset() {
  const db = secretKeyClient();
  return {
    /** The login to send a reset link to, and the record's id; null when nothing should be sent. */
    async request(email: string): Promise<{ id: string; userId: string } | null> {
      const result = await db.rpc("request_login_email", { p_kind: "password_reset", p_email: email });
      if (result.error) throw new Error(`Could not record the reset request: ${result.error.message}`);
      const row = (result.data as { id: string; user_id: string }[] | null)?.[0];
      return row ? { id: row.id, userId: row.user_id } : null;
    },
    async finish(id: string, status: "sent" | "held" | "failed" | "not_sent", note: string | null): Promise<void> {
      const result = await db.rpc("finish_login_email", { p_id: id, p_status: status, p_note: note });
      if (result.error) console.error(`Could not record the result of login email ${id}: ${result.error.message}`);
    },
  };
}

/**
 * The email address of the login an invitation key belongs to, while the
 * invitation is still good (see the team management migration); null
 * otherwise. Runs with the secret key, which may run this one function.
 */
export async function openInvitation(keyHash: string): Promise<string | null> {
  const result = await secretKeyClient().rpc("open_invitation", { p_key_hash: keyHash });
  if (result.error) throw new Error(`Could not check the invitation: ${result.error.message}`);
  return typeof result.data === "string" && result.data ? result.data : null;
}

function secretKeyClient(): SupabaseClient {
  if (!admin) {
    const cleaned = cleanSecretKey(setting("SUPABASE_SECRET_KEY"));
    const about = describeSecretKey(cleaned);
    if (!looksLikeSecretKey(cleaned.key)) {
      throw new MissingSettingError(
        `SUPABASE_SECRET_KEY should be a Supabase secret key (sb_secret_ then letters and digits). Saved value: ${about}.`,
      );
    }
    admin = createClient(setting("SUPABASE_URL"), cleaned.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        // If Supabase refuses the key, say which key was sent (safely), so a
        // wrong paste in Netlify can be told apart from a code fault.
        fetch: async (input, init) => {
          const response = await fetch(input, init);
          if (response.status === 401) console.error(`Supabase refused SUPABASE_SECRET_KEY (${about}).`);
          return response;
        },
      },
    });
  }
  return admin;
}
