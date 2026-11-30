// The app's private connection to the database. Server only.
//
// It uses Supabase's secret key, which bypasses row-level security, so it must
// never reach a browser. Two guards make sure of that:
//  - `server-only` makes the build fail if any browser code imports this file;
//  - the variables have no NEXT_PUBLIC_ prefix, so Next.js never puts them in
//    the code it sends to browsers.
// The values live in Netlify's environment variables (and in .env.local for
// local work), never in git.

import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

export class MissingSettingError extends Error {
  name = "MissingSettingError";
}

function setting(name: "SUPABASE_URL" | "SUPABASE_SECRET_KEY"): string {
  const value = process.env[name]?.trim();
  if (!value) throw new MissingSettingError(`The ${name} setting is missing. See docs/HANDOVER.md, "Settings".`);
  return value;
}

export function database(): SupabaseClient {
  if (!client) {
    const key = setting("SUPABASE_SECRET_KEY");
    if (!key.startsWith("sb_secret_")) {
      throw new MissingSettingError("SUPABASE_SECRET_KEY should be a Supabase secret key (it starts with sb_secret_).");
    }
    client = createClient(setting("SUPABASE_URL"), key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}
