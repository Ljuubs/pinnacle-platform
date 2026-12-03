// Delivering notification emails. Server only.
//
// The database decides who receives what: triggers and functions put each
// email in public.email_outbox. This file only delivers what is waiting
// there, acting as the signed-in person (who may deliver only the emails
// their own action caused; an Admin may deliver any, to retry). The secret
// key is not used.
//
// Delivery runs straight after each action that can queue an email. It never
// makes that action fail: a problem is recorded on the email and tried again
// later (an Admin can also press "Send waiting emails" on the emails page).
//
// Safety during the build: without RESEND_API_KEY nothing is sent (emails
// wait, and expire after a day); with it, only addresses on
// EMAIL_ALLOWED_RECIPIENTS receive anything, and the rest are held.

import "server-only";

import { isAllowed, readEmailSettings } from "../email/settings.ts";
import { renderEmail, type EmailKind } from "../email/templates.ts";
import { requireAdmin } from "./session.ts";
import { userDatabase } from "./supabase.ts";

import type { SupabaseClient } from "@supabase/supabase-js";

interface ClaimedEmail {
  id: string;
  kind: EmailKind;
  to_email: string;
  to_name: string;
  client_name: string;
  assessment_kind: "pre" | "post";
  due_on: string | null;
}

export interface DeliveryResult {
  configured: boolean;
  sent: number;
  held: number;
  failed: number;
}

/** Sends one email through Resend's API. Returns Resend's id for it. */
export async function sendWithResend(apiKey: string, from: string, to: string, email: { subject: string; text: string; html: string }, idempotencyKey: string): Promise<string> {
  // RESEND_API_URL exists only so tests can point at a stand-in service.
  const base = process.env.RESEND_API_URL?.trim() || "https://api.resend.com";
  const response = await fetch(`${base}/emails`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      // The same email is never sent twice, even if delivery is retried.
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ from, to: [to], subject: email.subject, text: email.text, html: email.html }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
  if (!response.ok || !body.id) {
    throw new Error(`The email service refused it (${response.status}${body.message ? `: ${body.message}` : ""}).`);
  }
  return body.id;
}

async function finish(db: SupabaseClient, id: string, result: "sent" | "held" | "failed", messageId: string | null, note: string | null) {
  const done = await db.rpc("finish_email", { p_id: id, p_result: result, p_provider_message_id: messageId, p_note: note });
  if (done.error) console.error(`Could not record the result of email ${id}: ${done.error.message}`);
}

/** Delivers the waiting emails this person may deliver. Never throws. */
export async function deliverPendingEmails(): Promise<DeliveryResult> {
  const result: DeliveryResult = { configured: false, sent: 0, held: 0, failed: 0 };
  try {
    const settings = readEmailSettings(process.env);
    if (!settings.apiKey) return result;
    result.configured = true;
    const db = await userDatabase();
    const claimed = await db.rpc("claim_emails", { p_limit: 20 });
    if (claimed.error) throw new Error(claimed.error.message);
    for (const e of (claimed.data ?? []) as ClaimedEmail[]) {
      if (!isAllowed(e.to_email, settings.allowed)) {
        await finish(db, e.id, "held", null, "Not sent: the address is not on the allowed list (EMAIL_ALLOWED_RECIPIENTS).");
        result.held++;
        continue;
      }
      try {
        const email = renderEmail(
          { kind: e.kind, toName: e.to_name, clientName: e.client_name, assessmentKind: e.assessment_kind, dueOn: e.due_on },
          settings.siteUrl,
        );
        const messageId = await sendWithResend(settings.apiKey, settings.from, e.to_email, email, `pinnacle-email-${e.id}`);
        await finish(db, e.id, "sent", messageId, null);
        result.sent++;
      } catch (error) {
        await finish(db, e.id, "failed", null, error instanceof Error ? error.message : String(error));
        result.failed++;
      }
    }
  } catch (error) {
    console.error(`Email delivery stopped: ${error instanceof Error ? error.message : String(error)}`);
  }
  return result;
}

export interface OutboxEmail {
  id: string;
  kind: EmailKind;
  toEmail: string;
  toName: string;
  clientName: string;
  assessmentKind: "pre" | "post";
  dueOn: string | null;
  createdAt: string;
  status: "pending" | "sent" | "held" | "failed" | "expired";
  attempts: number;
  sentAt: string | null;
  note: string | null;
}

/** Admins: the latest emails, newest first, and whether sending is set up. */
export async function listOutbox(limit = 100): Promise<{ emails: OutboxEmail[]; configured: boolean; allowed: string[]; siteUrl: string }> {
  await requireAdmin();
  const settings = readEmailSettings(process.env);
  const db = await userDatabase();
  const rows = await db
    .from("email_outbox")
    .select("id, kind, to_email, to_name, client_name, assessment_kind, due_on, created_at, status, attempts, sent_at, note")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (rows.error) throw new Error(`Could not load the emails: ${rows.error.message}`);
  return {
    configured: settings.apiKey !== null,
    allowed: settings.allowed,
    siteUrl: settings.siteUrl,
    emails: (rows.data ?? []).map((r) => ({
      id: r.id,
      kind: r.kind,
      toEmail: r.to_email,
      toName: r.to_name,
      clientName: r.client_name,
      assessmentKind: r.assessment_kind,
      dueOn: r.due_on,
      createdAt: r.created_at,
      status: r.status,
      attempts: r.attempts,
      sentAt: r.sent_at,
      note: r.note,
    })),
  };
}

/** Admins: try again now to send every waiting email. */
export async function retryPendingEmails(): Promise<DeliveryResult> {
  await requireAdmin();
  return deliverPendingEmails();
}
