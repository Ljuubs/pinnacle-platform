// Reading and writing assessments. Server only.
//
// Every function first checks who is signed in (requireTeam, requireAdmin or
// requireClient), then reads and writes as that person, so the database's
// access rules decide what comes back. A coach asking for a client they are
// not assigned simply gets "not found".

import "server-only";

import {
  answersFromForm,
  buildReport,
  buildSubmission,
  pairReports,
  visibleContent,
  type AnswerRow,
  type Content,
  type DomainScoreRow,
  type PairedReport,
  type PlainReport,
  type ScoringContent,
} from "../assessments/build.ts";
import { deliverPendingEmails } from "./email.ts";
import { requireClient, requireTeam } from "./session.ts";
import { userDatabase } from "./supabase.ts";

import type { SupabaseClient } from "@supabase/supabase-js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class NotFoundError extends Error {
  name = "NotFoundError";
}

/** Throws with the database's message, so failures are never silent. */
function check<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`Could not ${what}: ${result.error.message}`);
  if (result.data === null) throw new Error(`Could not ${what}: nothing came back.`);
  return result.data as NonNullable<T>;
}

interface AssignmentRow {
  id: string;
  kind: "pre" | "post";
  question_set_id: string;
  subject_client_id: string;
  created_at: string;
  completed_at: string | null;
  campaign_id: string | null;
  subject: { display_name: string };
}

async function assignment(db: SupabaseClient, id: string): Promise<AssignmentRow> {
  if (!UUID.test(id)) throw new NotFoundError("No such assessment.");
  const result = await db
    .from("assignments")
    .select(
      "id, kind, question_set_id, subject_client_id, created_at, completed_at, campaign_id, subject:clients!assignments_subject_client_id_fkey(display_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (result.error) throw new Error(`Could not load the assessment: ${result.error.message}`);
  if (!result.data) throw new NotFoundError("No such assessment.");
  return result.data as unknown as AssignmentRow;
}

/** Sections, domains and questions: what a survey and its scoring need. */
async function scoringContent(db: SupabaseClient, questionSetId: string): Promise<ScoringContent> {
  const [sections, domains, questions] = await Promise.all([
    db.from("sections").select("id, name, position"),
    db.from("domains").select("id, name, section_id, position, high_score_is_healthy"),
    db
      .from("questions")
      .select("id, code, domain_id, position, text, reverse_scored")
      .eq("question_set_id", questionSetId),
  ]);
  return {
    sections: check(sections, "load the sections"),
    domains: check(domains, "load the domains"),
    questions: check(questions, "load the questions"),
  };
}

/** The narrative library reports use now: the published one an Admin last chose (team only). */
async function libraryInUse(db: SupabaseClient): Promise<{ id: string; label: string }> {
  const row = check(
    await db.from("content_settings").select("narrative_libraries(id, name, version)").single(),
    "find the narrative library in use",
  ) as unknown as { narrative_libraries: { id: string; name: string; version: string } };
  const l = row.narrative_libraries;
  return { id: l.id, label: `${l.name} v${l.version}` };
}

/** Everything a report needs, narratives included (team only). */
async function reportContent(db: SupabaseClient, questionSetId: string): Promise<Content> {
  const library = await libraryInUse(db);
  const [content, narratives] = await Promise.all([
    scoringContent(db, questionSetId),
    db.from("narratives").select("domain_id, score_range, body").eq("library_id", library.id),
  ]);
  return { ...content, narratives: check(narratives, "load the narratives") };
}

export interface AssessmentSummary {
  id: string;
  kind: "pre" | "post";
  createdAt: string;
  completedAt: string | null;
}

export interface MyAssessment extends AssessmentSummary {
  dueOn: string | null;
  answered: number;
  total: number;
}

/** The signed-in client's own assessments, newest first, with how far each has got. */
export async function myAssessments(): Promise<MyAssessment[]> {
  const session = await requireClient();
  const db = await userDatabase();
  const [rows, progress] = await Promise.all([
    db
      .from("assignments")
      .select("id, kind, created_at, completed_at, campaigns(due_on)")
      .eq("respondent_client_id", session.clientId!)
      .order("created_at", { ascending: false }),
    db.rpc("assessment_progress"),
  ]);
  const counts = new Map(
    (check(progress, "load your progress") as { assignment_id: string; answered: number; total: number }[]).map((p) => [
      p.assignment_id,
      p,
    ]),
  );
  return (
    check(rows, "load your assessments") as unknown as {
      id: string;
      kind: "pre" | "post";
      created_at: string;
      completed_at: string | null;
      campaigns: { due_on: string | null } | null;
    }[]
  ).map((a) => ({
    id: a.id,
    kind: a.kind,
    createdAt: a.created_at,
    completedAt: a.completed_at,
    dueOn: a.campaigns?.due_on ?? null,
    answered: counts.get(a.id)?.answered ?? 0,
    total: counts.get(a.id)?.total ?? 0,
  }));
}

export interface SurveyQuestion {
  code: string;
  text: string;
}

export interface SurveySection {
  name: string;
  /** Inner Leadership items are sentence endings whose opening wording is still to be confirmed. */
  needsStem: boolean;
  questions: SurveyQuestion[];
}

export interface Survey {
  id: string;
  kind: "pre" | "post";
  completed: boolean;
  sections: SurveySection[];
  /** Answers already saved, by question code, so the survey resumes where the client stopped. */
  saved: Record<string, number>;
}

/** One of the signed-in client's own surveys. */
export async function getSurvey(id: string): Promise<Survey> {
  await requireClient();
  const db = await userDatabase();
  const a = await assignment(db, id);
  const [c, savedRows] = await Promise.all([
    scoringContent(db, a.question_set_id),
    a.completed_at
      ? Promise.resolve({ data: [], error: null })
      : db.from("answers").select("question_id, answer").eq("assignment_id", a.id),
  ]);
  const codeOf = new Map(c.questions.map((q) => [q.id, q.code]));
  const saved: Record<string, number> = {};
  for (const row of check(savedRows, "load your saved answers") as AnswerRow[]) {
    const code = codeOf.get(row.question_id);
    if (code) saved[code] = row.answer;
  }
  const sectionOf = new Map(c.domains.map((d) => [d.id, d.section_id]));
  const sectionOrder = [...c.sections].sort((x, y) => x.position - y.position);
  const questions = [...c.questions].sort((x, y) => x.position - y.position);
  return {
    id: a.id,
    kind: a.kind,
    completed: a.completed_at !== null,
    sections: sectionOrder
      .map((s) => ({
        name: s.name,
        needsStem: s.id === "inner-leadership",
        questions: questions
          .filter((q) => sectionOf.get(q.domain_id) === s.id)
          .map((q) => ({ code: q.code, text: q.text })),
      }))
      .filter((s) => s.questions.length > 0),
    saved,
  };
}

/**
 * Autosave: the signed-in client saves some answers (question code to 1–5)
 * to their own open assessment. Unknown codes and values outside 1 to 5 are
 * refused here; the database refuses anyone but the client who answers it,
 * and anything once it is submitted.
 */
export async function saveProgress(id: string, answers: Record<string, unknown>): Promise<void> {
  await requireClient();
  const db = await userDatabase();
  const a = await assignment(db, id);
  if (a.completed_at) throw new Error("This assessment has already been submitted.");
  const questions = check(
    await db.from("questions").select("id, code").eq("question_set_id", a.question_set_id),
    "load the questions",
  ) as { id: string; code: string }[];
  const idOf = new Map(questions.map((q) => [q.code, q.id]));
  const rows = Object.entries(answers).map(([code, value]) => {
    const questionId = idOf.get(code);
    if (!questionId || typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) {
      throw new AnswerSaveError("That answer could not be saved.");
    }
    return { question_id: questionId, answer: value };
  });
  if (rows.length === 0) return;
  const result = await db.rpc("save_answers", { p_assignment_id: a.id, p_answers: rows });
  if (result.error) throw new Error(`Could not save your answers: ${result.error.message}`);
}

export class AnswerSaveError extends Error {
  name = "AnswerSaveError";
}

/**
 * The signed-in client submits their answers. The tested engine works out the
 * scores; the database saves answers and scores in one step and checks them,
 * and refuses anyone but the client who answers this assessment.
 */
export async function submitSurvey(id: string, form: FormData): Promise<void> {
  await requireClient();
  const db = await userDatabase();
  const a = await assignment(db, id);
  if (a.completed_at) throw new Error("This assessment has already been submitted.");
  const c = await scoringContent(db, a.question_set_id);
  const submission = buildSubmission(c, answersFromForm(c.questions, form));
  const result = await db.rpc("submit_assessment", {
    p_assignment_id: a.id,
    p_answers: submission.answers,
    p_scores: submission.scores,
  });
  if (result.error) throw new Error(`Could not save the answers: ${result.error.message}`);
  // The team now has "submitted" emails waiting; this client's session delivers them.
  await deliverPendingEmails();
}

export interface ReportView extends PlainReport {
  clientId: string;
  clientName: string;
  kind: "pre" | "post";
  completedAt: string;
  libraryVersion: string;
  /** False when this viewer may see only some of the four sections. */
  complete: boolean;
  /**
   * Post-program only: this report beside the client's pre-program one from
   * the same cohort (narratives still chosen by the post score only).
   */
  paired?: PairedReport;
  /** Post-program only: when the paired pre-program assessment was submitted. */
  preCompletedAt?: string | null;
}

export type ReportResult = ReportView | { notSubmitted: true };

/** One submitted assessment's report, limited to what this viewer may see, or null if nothing is open. */
async function checkedReport(
  db: SupabaseClient,
  a: AssignmentRow,
): Promise<{ report: PlainReport; complete: boolean } | null> {
  const [content, answers, scores] = await Promise.all([
    reportContent(db, a.question_set_id),
    db.from("answers").select("question_id, answer").eq("assignment_id", a.id),
    db
      .from("domain_scores")
      .select("domain_id, formula_version, question_count, raw_sum, display_score, score_range")
      .eq("assignment_id", a.id),
  ]);
  const scoreRows = check(scores, "load the scores") as DomainScoreRow[];
  const visible = visibleContent(content, scoreRows);
  if (!visible) return null;
  const report = buildReport(visible, check(answers, "load the answers") as AnswerRow[], scoreRows);
  return { report, complete: visible.sections.length === content.sections.length };
}

/**
 * The pre-program assessment a post-program one is compared with: the same
 * client's assessment from the same cohort's pre-program campaign (which the
 * database keeps on the same question set). Null when there is none, or it
 * was never submitted.
 */
async function pairedPre(db: SupabaseClient, post: AssignmentRow): Promise<AssignmentRow | null> {
  if (!post.campaign_id) return null;
  // A coach sees a cohort's campaigns only while one of their clients is in it;
  // if not, the report shows the post-program scores alone.
  const postCampaign = await db.from("campaigns").select("cohort_id").eq("id", post.campaign_id).maybeSingle();
  if (postCampaign.error) throw new Error(`Could not load the post-program campaign: ${postCampaign.error.message}`);
  if (!postCampaign.data) return null;
  const campaign = postCampaign.data as { cohort_id: string };
  const preCampaign = await db
    .from("campaigns")
    .select("id")
    .eq("cohort_id", campaign.cohort_id)
    .eq("kind", "pre")
    .maybeSingle();
  if (preCampaign.error) throw new Error(`Could not load the pre-program campaign: ${preCampaign.error.message}`);
  if (!preCampaign.data) return null;
  const pre = await db
    .from("assignments")
    .select("id")
    .eq("campaign_id", preCampaign.data.id)
    .eq("subject_client_id", post.subject_client_id)
    .eq("respondent_client_id", post.subject_client_id)
    .eq("kind", "pre")
    .not("completed_at", "is", null)
    .maybeSingle();
  if (pre.error) throw new Error(`Could not load the pre-program assessment: ${pre.error.message}`);
  if (!pre.data) return null;
  const row = await assignment(db, pre.data.id);
  if (row.question_set_id !== post.question_set_id) {
    throw new Error("The pre- and post-program assessments use different question sets.");
  }
  return row;
}

/**
 * The report for the team: Admins and the client's coaches and therapists
 * see all of it (since 8 Dec 2026). Rebuilt and checked against the raw answers every
 * time it is shown. A post-program report also carries the client's
 * pre-program scores beside its own.
 */
export async function getReport(id: string): Promise<ReportResult> {
  await requireTeam();
  const db = await userDatabase();
  const a = await assignment(db, id);
  if (!a.completed_at) return { notSubmitted: true };
  const [own, preRow, library] = await Promise.all([
    checkedReport(db, a),
    a.kind === "post" ? pairedPre(db, a) : null,
    libraryInUse(db),
  ]);
  if (!own) throw new NotFoundError("No such assessment.");
  const view: ReportView = {
    ...own.report,
    clientId: a.subject_client_id,
    clientName: a.subject.display_name,
    kind: a.kind,
    completedAt: a.completed_at,
    libraryVersion: library.label,
    complete: own.complete,
  };
  if (a.kind === "post") {
    const pre = preRow ? await checkedReport(db, preRow) : null;
    view.paired = pairReports(own.report, pre?.report ?? null);
    view.preCompletedAt = pre ? preRow!.completed_at : null;
  }
  return view;
}
