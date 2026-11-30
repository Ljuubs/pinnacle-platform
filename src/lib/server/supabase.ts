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

import { cleanSecretKey, describeSecretKey, looksLikeSecretKey } from "../settings/secret-key.ts";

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
    const cleaned = cleanSecretKey(setting("SUPABASE_SECRET_KEY"));
    const about = describeSecretKey(cleaned);
    if (!looksLikeSecretKey(cleaned.key)) {
      throw new MissingSettingError(`SUPABASE_SECRET_KEY should be a Supabase secret key (sb_secret_ then letters and digits). Saved value: ${about}.`);
    }
    client = createClient(setting("SUPABASE_URL"), cleaned.key, {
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
  return client;
}
