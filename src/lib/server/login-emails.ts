// Login emails: an invitation to choose a password, and a password-reset
// link. Server only.
//
// Supabase makes a one-time link for the login (with the secret key, the
// only thing the app uses it for besides creating logins), and the email
// goes out through Resend like the notification emails, under the same
// allowed-address rule during the build. The link is never stored: the
// database records only that an email was asked for and what happened.
//
// The link points to our own /set-password page with the token in it, not
// to Supabase directly. That page asks the person to press a button before
// the token is used, because some email security scanners open every link in
// an email, which would otherwise use up a one-time link before the person
// sees it.

import "server-only";

import { isAllowed, readEmailSettings } from "../email/settings.ts";
import { renderLoginEmail, type LoginEmailKind } from "../email/templates.ts";
import { sendWithResend } from "./email.ts";
import { loginAdmin } from "./supabase.ts";

/** How long a login link works. Must match Supabase's "Email OTP Expiration" (Authentication, Providers, Email); 1 hour is its default. */
export const LOGIN_LINK_HOURS = 1;

export type LoginEmailResult = "sent" | "held" | "failed" | "not_sent";

export interface LoginEmailOutcome {
  status: LoginEmailResult;
  note: string | null;
}

/** The link type Supabase makes: "invite" for someone who has never chosen a password, otherwise "recovery". */
export type LinkType = "invite" | "recovery";

/** Why an email to this address cannot go out now, or null if it can. */
export function cannotEmail(email: string): string | null {
  const settings = readEmailSettings(process.env);
  if (!settings.apiKey) return "Email sending is not set up yet (RESEND_API_KEY).";
  if (!isAllowed(email, settings.allowed)) return "During the build, email goes only to addresses on the allowed list (EMAIL_ALLOWED_RECIPIENTS).";
  return null;
}

/**
 * Makes a one-time link and emails it. Never throws: the outcome says what
 * happened, so the caller can record it. The login must exist already.
 */
export async function sendLoginLink(opts: {
  kind: LoginEmailKind;
  linkType: LinkType;
  email: string;
  toName: string;
  recordId: string | null;
}): Promise<LoginEmailOutcome> {
  try {
    const settings = readEmailSettings(process.env);
    const blocked = cannotEmail(opts.email);
    if (blocked || !settings.apiKey) return { status: settings.apiKey ? "held" : "not_sent", note: `Not sent, and no link was made. ${blocked}` };
    const made = await loginAdmin().generateLink({ type: opts.linkType, email: opts.email });
    const token = made.data?.properties?.hashed_token;
    if (made.error || !token) return { status: "failed", note: `Supabase did not make the link: ${made.error?.message ?? "no token"}` };
    const link = new URL("/set-password", settings.siteUrl);
    link.searchParams.set("type", opts.linkType);
    link.searchParams.set("token", token);
    const email = renderLoginEmail({ kind: opts.kind, toName: opts.toName, link: link.toString(), validForHours: LOGIN_LINK_HOURS });
    const key = `pinnacle-login-${opts.recordId ?? crypto.randomUUID()}`;
    await sendWithResend(settings.apiKey, settings.from, opts.email, email, key);
    return { status: "sent", note: null };
  } catch (error) {
    return { status: "failed", note: error instanceof Error ? error.message : String(error) };
  }
}
