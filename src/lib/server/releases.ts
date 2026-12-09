// Releasing reports to clients, and reminders. Server only.
//
// Releasing: the report is built and checked against the raw answers (as
// every time it is shown), rendered to the PDF, and kept as a frozen copy:
// the PDF as a file in the private "released-reports" storage bucket (since
// 12 Dec 2026; earlier reports kept theirs inside the database), and the
// data it was drawn from in the database, with the file's fingerprint. The
// client sees that copy, never a fresh rendering, so a later change to the
// narratives or the design never alters a report already delivered.

import "server-only";

import { createHash, randomUUID } from "node:crypto";

import { designReport } from "../report/designed.ts";
import { renderReportPdf } from "../report/pdf.tsx";
import { templateFor } from "../report/template.ts";
import { getReport, NotFoundError } from "./assessments.ts";
import { deliverPendingEmails } from "./email.ts";
import { requireClient, requireTeam } from "./session.ts";
import { userDatabase } from "./supabase.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A reason shown back to the team member (for example, "already released"). */
export class ReleaseError extends Error {
  name = "ReleaseError";
}

/** The database's own refusals that are worth showing as they are. */
const PLAIN_REFUSALS = [
  "This report has already been released.",
  "This assessment has not been submitted yet.",
  "A reminder was already sent in the last 24 hours.",
  "This client has no login yet, so there is no one to email.",
  "This assessment has already been submitted.",
  "Only an Admin or the client's coach can release this report.",
];

function refusal(message: string): ReleaseError | null {
  const plain = PLAIN_REFUSALS.find((p) => message.includes(p));
  return plain ? new ReleaseError(plain) : null;
}

const REPORT_BUCKET = "released-reports";

export interface ReleaseInfo {
  id: string;
  releasedAt: string;
  withdrawnAt: string | null;
}

/** The releases of one assessment, newest first (team: whether and when it was released). */
export async function releasesOf(assignmentId: string): Promise<ReleaseInfo[]> {
  await requireTeam();
  if (!UUID.test(assignmentId)) throw new NotFoundError("No such assessment.");
  const db = await userDatabase();
  const rows = await db
    .from("report_releases")
    .select("id, released_at, withdrawn_at")
    .eq("assignment_id", assignmentId)
    .order("released_at", { ascending: false });
  if (rows.error) throw new Error(`Could not load the releases: ${rows.error.message}`);
  return (rows.data ?? []).map((r) => ({ id: r.id, releasedAt: r.released_at, withdrawnAt: r.withdrawn_at }));
}

/** Admins and the client's coaches: releases a submitted, complete report to its client. */
export async function releaseReport(assignmentId: string): Promise<void> {
  await requireTeam();
  const report = await getReport(assignmentId);
  if ("notSubmitted" in report) throw new ReleaseError("This assessment has not been submitted yet.");
  if (!report.complete) throw new ReleaseError("Only a complete report can be released.");
  const designed = designReport(report, templateFor(report.kind));
  const pdf = Buffer.from(await renderReportPdf(designed));
  const db = await userDatabase();
  // The file goes in first, under the client and assessment it belongs to;
  // the database then checks it is there before recording the release.
  const path = `${report.clientId}/${assignmentId}/${randomUUID()}.pdf`;
  const stored = await db.storage
    .from(REPORT_BUCKET)
    .upload(path, pdf, { contentType: "application/pdf", upsert: false });
  if (stored.error) throw new Error(`Could not store the report file: ${stored.error.message}`);
  const released = await db.rpc("release_report", {
    p_assignment_id: assignmentId,
    p_pdf_path: path,
    p_pdf_sha256: createHash("sha256").update(pdf).digest("hex"),
    p_pdf_size: pdf.length,
    p_snapshot: designed,
    p_template_version: designed.templateVersion,
  });
  if (released.error) {
    throw refusal(released.error.message) ?? new Error(`Could not release the report: ${released.error.message}`);
  }
  await deliverPendingEmails();
}

/** Admins and the client's coaches: withdraws a release; the client no longer sees it. */
export async function withdrawReport(releaseId: string): Promise<void> {
  await requireTeam();
  if (!UUID.test(releaseId)) throw new NotFoundError("No such released report.");
  const db = await userDatabase();
  const done = await db.rpc("withdraw_report", { p_release_id: releaseId });
  if (done.error) {
    if (done.error.message.includes("No such released report")) throw new ReleaseError("This report is not released, or not yours to withdraw.");
    throw new Error(`Could not withdraw the report: ${done.error.message}`);
  }
}

/** An Admin or the client's coach reminds a client who has not yet submitted. */
export async function sendReminder(assignmentId: string): Promise<void> {
  await requireTeam();
  if (!UUID.test(assignmentId)) throw new NotFoundError("No such assessment.");
  const db = await userDatabase();
  const done = await db.rpc("send_reminder", { p_assignment_id: assignmentId });
  if (done.error) throw refusal(done.error.message) ?? new Error(`Could not send the reminder: ${done.error.message}`);
  await deliverPendingEmails();
}

export interface MyReport {
  id: string;
  assignmentId: string;
  kind: "pre" | "post";
  releasedAt: string;
}

/** The signed-in client's released reports, newest first. */
export async function myReports(): Promise<MyReport[]> {
  await requireClient();
  const db = await userDatabase();
  const rows = await db
    .from("report_releases")
    .select("id, assignment_id, kind, released_at")
    .is("withdrawn_at", null)
    .order("released_at", { ascending: false });
  if (rows.error) throw new Error(`Could not load your reports: ${rows.error.message}`);
  return (rows.data ?? []).map((r) => ({
    id: r.id,
    assignmentId: r.assignment_id,
    kind: r.kind,
    releasedAt: r.released_at,
  }));
}

/**
 * The frozen PDF of a release: for the client it belongs to (while it is not
 * withdrawn), an Admin, or the client's coach. Anyone else gets "not found".
 */
export async function releasedPdf(releaseId: string): Promise<{ pdf: Buffer; kind: "pre" | "post" }> {
  if (!UUID.test(releaseId)) throw new NotFoundError("No such report.");
  const db = await userDatabase();
  const where = await db.rpc("released_report_file", { p_release_id: releaseId });
  if (where.error) throw new Error(`Could not load the report: ${where.error.message}`);
  const row = (where.data as { pdf_path: string | null; pdf_sha256: string; kind: "pre" | "post" }[] | null)?.[0];
  if (!row) throw new NotFoundError("No such report.");
  if (row.pdf_path) {
    const file = await db.storage.from(REPORT_BUCKET).download(row.pdf_path);
    if (file.error || !file.data) throw new Error(`Could not load the report file: ${file.error?.message ?? "empty"}`);
    const pdf = Buffer.from(await file.data.arrayBuffer());
    // The file must be exactly the one released.
    if (createHash("sha256").update(pdf).digest("hex") !== row.pdf_sha256)
      throw new Error("The stored report file does not match the one released.");
    return { pdf, kind: row.kind };
  }
  // Released before 12 Dec 2026: the PDF is inside the database.
  const pdf = await db.rpc("released_report_pdf", { p_release_id: releaseId });
  if (pdf.error) throw new Error(`Could not load the report: ${pdf.error.message}`);
  if (typeof pdf.data !== "string" || pdf.data === "") throw new NotFoundError("No such report.");
  return { pdf: Buffer.from(pdf.data.replace(/\s+/g, ""), "base64"), kind: row.kind };
}
