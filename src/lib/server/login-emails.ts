// Login emails: an invitation to choose a password, and a password-reset
// link. Server only.
//
// Emails go out through Resend like the notification emails, to any
// address (there is no allowed list). No working link is stored:
// the database records only that an email was asked for and what happened.
//
//  - A password reset carries a one-time link Supabase makes (with the
//    secret key), which runs out after an hour.
//  - An invitation never runs out (Mike, 3 Dec 2026): it carries our own
//    random key, whose fingerprint the database keeps. When the person opens
//    it, the server checks the key and only then asks Supabase for a fresh
//    one-time link, used at once. It works until they have chosen a
//    password, it is sent again (the newer one replaces it), or their access
//    is removed.
//
// Both point to our own /set-password page, which uses the link only when
// the person presses "Continue", because some email security scanners open
// every link in an email and would otherwise use it up.

import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { isTestAddress, readEmailSettings, TEST_ADDRESS_NOTE } from "../email/settings.ts";
import { renderLoginEmail } from "../email/templates.ts";
import { sendWithResend } from "./email.ts";
import { loginAdmin, openInvitation } from "./supabase.ts";
import { loadLibrary } from "./library.ts";

/** How long a password-reset link works. Must match Supabase's "Email OTP Expiration" (Authentication, Providers, Email); 1 hour is its default. Invitations never expire. */
export const LOGIN_LINK_HOURS = 1;

export type LoginEmailResult = "sent" | "held" | "failed" | "not_sent";

export interface LoginEmailOutcome {
  status: LoginEmailResult;
  note: string | null;
}

/** Why login emails cannot go out now, or null if they can. */
export function cannotEmail(): string | null {
  const settings = readEmailSettings(process.env);
  if (!settings.apiKey) return "Email sending is not set up yet (RESEND_API_KEY).";
  return null;
}

/** A new invitation key (sent in the link) and its fingerprint (kept in the database). */
export function newInvitationKey(): { key: string; hash: string } {
  const key = randomBytes(32).toString("base64url");
  return { key, hash: invitationKeyHash(key) };
}

export const invitationKeyHash = (key: string) => createHash("sha256").update(key).digest("hex");

/**
 * Emails a login link. Never throws: the outcome says what happened, so the
 * caller can record it. The login must exist already.
 *  - An invitation carries the key the caller has just recorded; it never
 *    expires (see /set-password).
 *  - A password reset carries a one-time Supabase link, made here.
 */
export async function sendLoginLink(
  opts: { email: string; toName: string; recordId: string | null } & (
    | { kind: "login_invitation"; invitationKey: string }
    | { kind: "password_reset" }
  ),
): Promise<LoginEmailOutcome> {
  try {
    const settings = readEmailSettings(process.env);
    const blocked = cannotEmail();
    if (blocked || !settings.apiKey)
      return { status: settings.apiKey ? "held" : "not_sent", note: `Not sent. ${blocked}` };
    if (isTestAddress(opts.email)) return { status: "held", note: TEST_ADDRESS_NOTE };
    const link = new URL("/set-password", settings.siteUrl);
    if (opts.kind === "login_invitation") {
      link.searchParams.set("type", "invitation");
      link.searchParams.set("token", opts.invitationKey);
    } else {
      const made = await loginAdmin().generateLink({ type: "recovery", email: opts.email });
      const token = made.data?.properties?.hashed_token;
      if (made.error || !token)
        return { status: "failed", note: `Supabase did not make the link: ${made.error?.message ?? "no token"}` };
      link.searchParams.set("type", "recovery");
      link.searchParams.set("token", token);
    }
    const library = await loadLibrary();
    const email = renderLoginEmail(
      {
        kind: opts.kind,
        toName: opts.toName,
        link: link.toString(),
        validForHours: opts.kind === "password_reset" ? LOGIN_LINK_HOURS : null,
      },
      library.builtIn[opts.kind],
      library.tags,
    );
    const key = `pinnacle-login-${opts.recordId ?? crypto.randomUUID()}`;
    await sendWithResend(settings.apiKey, settings.from, opts.email, email, key);
    return { status: "sent", note: null };
  } catch (error) {
    return { status: "failed", note: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Someone has opened an invitation and pressed Continue: if the invitation
 * is still good, a fresh one-time Supabase link for their login, to use at
 * once in the browser; null otherwise.
 */
export async function redeemInvitation(key: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(key)) return null;
  const email = await openInvitation(invitationKeyHash(key));
  if (!email) return null;
  const made = await loginAdmin().generateLink({ type: "invite", email });
  const token = made.data?.properties?.hashed_token;
  if (made.error || !token) throw new Error(`Supabase did not make the link: ${made.error?.message ?? "no token"}`);
  return token;
}
