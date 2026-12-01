// Where an assessment stands, in words the team and clients read. Pure
// functions, no database, so they are tested directly.

export type StageName = "not-started" | "in-progress" | "submitted";

export interface Progress {
  completedAt: string | null;
  answered: number;
  total: number;
  lastSavedAt: string | null;
}

export interface Stage {
  stage: StageName;
  /** Short label, e.g. "In progress: 32 of 70 answered". */
  label: string;
  /** True when the due date has passed and the assessment is not submitted. */
  overdue: boolean;
}

/** A date such as 30 November 2026, in British style. Accepts 2026-11-30 or a full timestamp. */
export function longDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}

/** Today's date as YYYY-MM-DD (UTC), the form due dates are stored in. */
export const today = (now: Date = new Date()) => now.toISOString().slice(0, 10);

export function stageOf(p: Progress, dueOn: string | null = null, now: Date = new Date()): Stage {
  const overdue = !p.completedAt && dueOn !== null && dueOn < today(now);
  if (p.completedAt) return { stage: "submitted", label: `Submitted ${longDate(p.completedAt)}`, overdue: false };
  if (p.answered > 0) return { stage: "in-progress", label: `In progress: ${p.answered} of ${p.total} answered`, overdue };
  return { stage: "not-started", label: "Not started", overdue };
}

export interface Tally {
  sent: number;
  notStarted: number;
  inProgress: number;
  submitted: number;
}

/** Counts for a campaign's summary line. */
export function tally(stages: Stage[]): Tally {
  return {
    sent: stages.length,
    notStarted: stages.filter((s) => s.stage === "not-started").length,
    inProgress: stages.filter((s) => s.stage === "in-progress").length,
    submitted: stages.filter((s) => s.stage === "submitted").length,
  };
}

/** Where the survey should open: the first statement not yet answered (by position), or the first. */
export function resumeAt(codes: string[], answered: Record<string, number>): string | null {
  return codes.find((c) => !(c in answered)) ?? codes[0] ?? null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A date typed into a form: YYYY-MM-DD and a real calendar date, or null when left empty. Throws otherwise. */
export function parseDate(value: string): string | null {
  const v = value.trim();
  if (v === "") return null;
  if (!DATE.test(v) || new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) {
    throw new RangeError("Please give a date such as 2027-01-18.");
  }
  return v;
}
