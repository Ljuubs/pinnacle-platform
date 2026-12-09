// Where each client in a coach's caseload stands (coach dashboard, 8 Dec
// 2026). Pure functions, no database, so they are tested directly.

/** The parts of an assessment's status these functions need. */
export interface AssessmentState {
  kind: "pre" | "post";
  stage: "not-started" | "in-progress" | "submitted";
  overdue: boolean;
  answered: number;
  total: number;
  submitted: boolean;
  releasedAt: string | null;
}

/** Where a client stands, as one label on their card. */
export type CardStage = "not-sent" | "sent" | "in-progress" | "overdue" | "submitted" | "released";

/**
 * How many of the seven programme steps are done, counted in order (joined;
 * pre-program sent, submitted, report released; the same for post-program).
 */
export function stepsDone(pre: AssessmentState | null, post: AssessmentState | null): number {
  const steps = [true, !!pre, !!pre?.submitted, !!pre?.releasedAt, !!post, !!post?.submitted, !!post?.releasedAt];
  const first = steps.findIndex((s) => !s);
  return first === -1 ? steps.length : first;
}

/** The card's label for the client's latest assessment. */
export function cardStage(a: AssessmentState | null): CardStage {
  if (!a) return "not-sent";
  if (a.releasedAt) return "released";
  if (a.submitted) return "submitted";
  if (a.overdue) return "overdue";
  return a.stage === "in-progress" ? "in-progress" : "sent";
}

/** The line under the steps, in plain words. */
export function stageLine(a: AssessmentState | null): string {
  if (!a) return "No assessment sent yet";
  const kind = a.kind === "pre" ? "Pre-program" : "Post-program";
  if (a.releasedAt) return `${kind} report released`;
  if (a.submitted) return `${kind} submitted, report to release`;
  if (a.stage === "in-progress") return `${kind}: ${a.answered} of ${a.total} answered`;
  return `${kind} sent, not started`;
}

/** Notes shown on one page of a client's notes library. */
export const NOTES_PER_PAGE = 6;

/** The notes that match a search and an author, and the page asked for (kept in range). */
export function notesPage<T extends { subject: string; body: string; authorName: string; authorId: string | null }>(
  notes: T[],
  query: string,
  authorId: string | null,
  page: number,
): { shown: T[]; slice: T[]; page: number; pages: number } {
  const q = query.trim().toLowerCase();
  const shown = notes.filter(
    (n) => (!authorId || n.authorId === authorId) && (!q || `${n.subject} ${n.body} ${n.authorName}`.toLowerCase().includes(q)),
  );
  const pages = Math.max(1, Math.ceil(shown.length / NOTES_PER_PAGE));
  const current = Math.min(Math.max(0, page), pages - 1);
  return { shown, slice: shown.slice(current * NOTES_PER_PAGE, (current + 1) * NOTES_PER_PAGE), page: current, pages };
}
