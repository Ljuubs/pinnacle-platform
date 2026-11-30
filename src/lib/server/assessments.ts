// Data access for the demo survey and report. Server only.
//
// Every function checks demo access first and returns only what the page
// needs. Until logins exist this is the one place the app reads or writes
// assessments.

import "server-only";

import {
  answersFromForm,
  buildReport,
  buildSubmission,
  type AnswerRow,
  type Content,
  type DomainScoreRow,
  type PlainReport,
} from "../assessments/build.ts";
import { NARRATIVE_LIBRARY } from "../content/migration.ts";
import { requireDemoAccess } from "./demo-access.ts";
import { database } from "./supabase.ts";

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
  created_at: string;
  completed_at: string | null;
  subject: { display_name: string };
}

async function assignment(id: string): Promise<AssignmentRow> {
  if (!UUID.test(id)) throw new NotFoundError("No such assessment.");
  const result = await database()
    .from("assignments")
    .select("id, kind, question_set_id, created_at, completed_at, subject:clients!assignments_subject_client_id_fkey(display_name)")
    .eq("id", id)
    .maybeSingle();
  if (result.error) throw new Error(`Could not load the assessment: ${result.error.message}`);
  if (!result.data) throw new NotFoundError("No such assessment.");
  return result.data as unknown as AssignmentRow;
}

async function content(questionSetId: string): Promise<Content> {
  const db = database();
  const library = check(
    await db
      .from("narrative_libraries")
      .select("id")
      .eq("name", NARRATIVE_LIBRARY.name)
      .eq("version", NARRATIVE_LIBRARY.version)
      .single(),
    "find the narrative library",
  );
  const [sections, domains, questions, narratives] = await Promise.all([
    db.from("sections").select("id, name, position"),
    db.from("domains").select("id, name, section_id, position, high_score_is_healthy"),
    db.from("questions").select("id, code, domain_id, position, text, reverse_scored").eq("question_set_id", questionSetId),
    db.from("narratives").select("domain_id, score_range, body").eq("library_id", library.id),
  ]);
  return {
    sections: check(sections, "load the sections"),
    domains: check(domains, "load the domains"),
    questions: check(questions, "load the questions"),
    narratives: check(narratives, "load the narratives"),
  };
}

export interface AssessmentSummary {
  id: string;
  clientName: string;
  kind: "pre" | "post";
  createdAt: string;
  completedAt: string | null;
}

export interface ClientSummary {
  id: string;
  name: string;
  assessments: AssessmentSummary[];
}

/** Every fake client and their assessments, newest first. */
export async function listClients(): Promise<ClientSummary[]> {
  await requireDemoAccess();
  const rows = check(
    await database()
      .from("clients")
      .select("id, display_name, assignments!assignments_subject_client_id_fkey(id, kind, created_at, completed_at)")
      .order("display_name"),
    "load the clients",
  ) as unknown as {
    id: string;
    display_name: string;
    assignments: { id: string; kind: "pre" | "post"; created_at: string; completed_at: string | null }[];
  }[];
  return rows.map((c) => ({
    id: c.id,
    name: c.display_name,
    assessments: [...c.assignments]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((a) => ({ id: a.id, clientName: c.display_name, kind: a.kind, createdAt: a.created_at, completedAt: a.completed_at })),
  }));
}

/** Starts a fresh pre-program assessment for a fake client, on the same question set as their first one. */
export async function startAssessment(clientId: string): Promise<string> {
  await requireDemoAccess();
  if (!UUID.test(clientId)) throw new NotFoundError("No such client.");
  const db = database();
  const set = check(
    await db
      .from("question_sets")
      .select("id")
      .eq("name", "Summit assessment")
      .order("version", { ascending: false })
      .limit(1)
      .single(),
    "find the question set",
  );
  const created = check(
    await db
      .from("assignments")
      .insert({ subject_client_id: clientId, respondent_client_id: clientId, question_set_id: set.id, kind: "pre" })
      .select("id")
      .single(),
    "start the assessment",
  );
  return created.id as string;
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
  clientName: string;
  kind: "pre" | "post";
  completed: boolean;
  sections: SurveySection[];
}

export async function getSurvey(id: string): Promise<Survey> {
  await requireDemoAccess();
  const a = await assignment(id);
  const c = await content(a.question_set_id);
  const sectionOf = new Map(c.domains.map((d) => [d.id, d.section_id]));
  const sectionOrder = [...c.sections].sort((x, y) => x.position - y.position);
  const questions = [...c.questions].sort((x, y) => x.position - y.position);
  return {
    id: a.id,
    clientName: a.subject.display_name,
    kind: a.kind,
    completed: a.completed_at !== null,
    sections: sectionOrder
      .map((s) => ({
        name: s.name,
        needsStem: s.id === "inner-leadership",
        questions: questions.filter((q) => sectionOf.get(q.domain_id) === s.id).map((q) => ({ code: q.code, text: q.text })),
      }))
      .filter((s) => s.questions.length > 0),
  };
}

/** Scores the answers with the tested engine and saves answers and scores in one step. */
export async function submitSurvey(id: string, form: FormData): Promise<void> {
  await requireDemoAccess();
  const a = await assignment(id);
  if (a.completed_at) throw new Error("This assessment has already been submitted.");
  const c = await content(a.question_set_id);
  const submission = buildSubmission(c, answersFromForm(c.questions, form));
  const result = await database().rpc("submit_assessment", {
    p_assignment_id: a.id,
    p_answers: submission.answers,
    p_scores: submission.scores,
  });
  if (result.error) throw new Error(`Could not save the answers: ${result.error.message}`);
}

export interface ReportView extends PlainReport {
  clientName: string;
  kind: "pre" | "post";
  completedAt: string;
  libraryVersion: string;
}

/** The plain report, rebuilt and checked against the raw answers every time it is shown. */
export async function getReport(id: string): Promise<ReportView | { notSubmitted: true }> {
  await requireDemoAccess();
  const a = await assignment(id);
  if (!a.completed_at) return { notSubmitted: true };
  const db = database();
  const [c, answers, scores] = await Promise.all([
    content(a.question_set_id),
    db.from("answers").select("question_id, answer").eq("assignment_id", a.id),
    db
      .from("domain_scores")
      .select("domain_id, formula_version, question_count, raw_sum, display_score, score_range")
      .eq("assignment_id", a.id),
  ]);
  const report = buildReport(
    c,
    check(answers, "load the answers") as AnswerRow[],
    check(scores, "load the scores") as DomainScoreRow[],
  );
  return {
    ...report,
    clientName: a.subject.display_name,
    kind: a.kind,
    completedAt: a.completed_at,
    libraryVersion: `${NARRATIVE_LIBRARY.name} v${NARRATIVE_LIBRARY.version}`,
  };
}
