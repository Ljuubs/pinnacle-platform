"use client";

// The browser's connection to Supabase, used only for signing in and for
// two-factor login. Signing in from the browser (rather than through our
// server) means Supabase's own limits on repeated sign-in attempts apply to
// each visitor's own address. The address and publishable key are handed
// over by the page; neither is secret.

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface PublicSettings {
  url: string;
  publishableKey: string;
}

export function browserDatabase({ url, publishableKey }: PublicSettings): SupabaseClient {
  return createBrowserClient(url, publishableKey);
}

/** Supabase's wording, turned into plain words for the screen. */
export function friendlyAuthError(error: { message: string; status?: number; code?: string }): string {
  if (error.status === 429 || error.code === "over_request_rate_limit") {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (error.code === "user_banned") return "This login no longer has access. Please contact the Pinnacle team.";
  if (error.code === "invalid_credentials") return "That email address and password do not match.";
  if (error.code === "mfa_verification_failed") return "That code was not right. Codes change every 30 seconds; please try the current one.";
  return error.message;
}
