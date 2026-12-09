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
// Without RESEND_API_KEY nothing is sent (emails wait, and expire after a
// day). With it, email goes to any address the team has entered: there is no
// allowed list (Mike, 3 Dec 2026). Keeping to invented people until the
// security review is a rule for the team, not something this code enforces.

import "server-only";

import { isTestAddress, readEmailSettings, TEST_ADDRESS_NOTE } from "../email/settings.ts";
import { renderEmail, type EmailKind } from "../email/templates.ts";
import { requireAdmin } from "./session.ts";
import { userDatabase } from "./supabase.ts";
import { loadLibrary } from "./library.ts";

import type { SupabaseClient } from "@supabase/supabase-js";

interface ClaimedEmail {
  id: string;
  kind: EmailKind | "custom";
  prepared_subject: string | null;
  prepared_text: string | null;
  prepared_html: string | null;
  to_email: string;
  to_name: string;
  client_name: string;
  assessment_kind: "pre" | "post" | null;
  due_on: string | null;
  client_id: string | null;
}

export interface DeliveryResult {
  configured: boolean;
  sent: number;
  held: number;
  failed: number;
}

/** Sends one email through Resend's API. Returns Resend's id for it. */
export async function sendWithResend(
  apiKey: string,
  from: string,
  to: string,
  email: { subject: string; text: string; html: string },
  idempotencyKey: string,
): Promise<string> {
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

async function finish(
  db: SupabaseClient,
  id: string,
  result: "sent" | "held" | "failed",
  messageId: string | null,
  note: string | null,
  sent: { subject: string; text: string } | null = null,
) {
  const done = await db.rpc("finish_email", {
    p_id: id,
    p_result: result,
    p_provider_message_id: messageId,
    p_note: note,
    p_subject: sent?.subject ?? null,
    p_text: sent?.text ?? null,
  });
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
    const emails = (claimed.data ?? []) as ClaimedEmail[];
    const library = emails.length ? await loadLibrary(db) : null;
    for (const e of emails) {
      if (isTestAddress(e.to_email)) {
        await finish(db, e.id, "held", null, TEST_ADDRESS_NOTE);
        result.held++;
        continue;
      }
      try {
        // An email from the library was prepared when it was sent; the others are built now.
        const email =
          e.kind === "custom"
            ? { subject: e.prepared_subject ?? "", text: e.prepared_text ?? "", html: e.prepared_html ?? "" }
            : renderEmail(
                {
                  kind: e.kind,
                  toName: e.to_name,
                  clientName: e.client_name,
                  assessmentKind: e.assessment_kind ?? "pre",
                  dueOn: e.due_on,
                  clientId: e.client_id,
                },
                settings.siteUrl,
                library?.builtIn[e.kind],
              );
        const messageId = await sendWithResend(
          settings.apiKey,
          settings.from,
          e.to_email,
          email,
          `pinnacle-email-${e.id}`,
        );
        await finish(db, e.id, "sent", messageId, null, email);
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
  kind: EmailKind | "custom";
  /** For an email from the library: its name when it was sent. */
  templateName: string | null;
  toEmail: string;
  toName: string;
  clientName: string;
  assessmentKind: "pre" | "post" | null;
  dueOn: string | null;
  createdAt: string;
  status: "pending" | "sent" | "held" | "failed" | "expired";
  attempts: number;
  sentAt: string | null;
  note: string | null;
  /** What it said, as sent (kept for emails sent from 3 Dec 2026). */
  sentSubject: string | null;
  sentText: string | null;
}

/** Admins: the latest emails, newest first, and whether sending is set up. */
export async function listOutbox(
  page = 1,
  perPage = 20,
): Promise<{
  emails: OutboxEmail[];
  total: number;
  counts: Partial<Record<OutboxEmail["status"], number>>;
  configured: boolean;
  siteUrl: string;
}> {
  await requireAdmin();
  const settings = readEmailSettings(process.env);
  const db = await userDatabase();
  const rows = await db
    .from("email_outbox")
    .select(
      "id, kind, to_email, to_name, client_name, assessment_kind, due_on, created_at, status, attempts, sent_at, note, sent_subject, sent_text, template_name, prepared_subject, prepared_text",
    )
    .order("created_at", { ascending: false })
    .range((page - 1) * perPage, page * perPage - 1);
  if (rows.error) throw new Error(`Could not load the emails: ${rows.error.message}`);
  const statuses = ["pending", "sent", "held", "failed", "expired"] as const;
  const tallies = await Promise.all(
    statuses.map((status) => db.from("email_outbox").select("id", { count: "exact", head: true }).eq("status", status)),
  );
  const counts: Partial<Record<OutboxEmail["status"], number>> = {};
  statuses.forEach((status, i) => {
    if (tallies[i].count) counts[status] = tallies[i].count;
  });
  return {
    total: Object.values(counts).reduce((a, b) => a + (b ?? 0), 0),
    counts,
    configured: settings.apiKey !== null,
    siteUrl: settings.siteUrl,
    emails: (rows.data ?? []).map((r) => ({
      id: r.id,
      kind: r.kind,
      templateName: r.template_name,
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
      sentSubject: r.sent_subject ?? r.prepared_subject,
      sentText: r.sent_text ?? r.prepared_text,
    })),
  };
}

/** Admins: try again now to send every waiting email. */
export async function retryPendingEmails(): Promise<DeliveryResult> {
  await requireAdmin();
  return deliverPendingEmails();
}
