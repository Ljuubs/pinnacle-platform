// Where each client stands on the team's Clients page (Mike, 8 Dec 2026):
// one step for the pre-program assessment and one for the post-program,
// each ending with its own report, so a label always says which report it
// means. Pure functions, no database, so they are tested directly.

export type StepName = "not-sent" | "sent" | "in-progress" | "to-release" | "released";

/** The parts of an assessment's status that the Clients page needs. */
export interface StepInput {
  stage: "not-started" | "in-progress" | "submitted";
  answered: number;
  total: number;
  overdue: boolean;
  releasedAt: string | null;
}

export interface Step {
  step: StepName;
  /** The label's words, e.g. "32 of 70 answered" or "Report to release". */
  text: string;
  overdue: boolean;
}

/** Steps in the order a client moves through them, for sorting. */
export const STEP_ORDER: StepName[] = ["not-sent", "sent", "in-progress", "to-release", "released"];

/** One assessment's step: not sent, sent, answers in progress, report to release, or report released. */
export function stepOf(a: StepInput | null): Step {
  if (!a) return { step: "not-sent", text: "Not sent", overdue: false };
  if (a.stage === "submitted") {
    return a.releasedAt
      ? { step: "released", text: "Report released", overdue: false }
      : { step: "to-release", text: "Report to release", overdue: false };
  }
  // Past its due date: one label that says so, so every row keeps one line.
  if (a.stage === "in-progress") {
    return {
      step: "in-progress",
      text: a.overdue ? `${a.answered} of ${a.total}, past due date` : `${a.answered} of ${a.total} answered`,
      overdue: a.overdue,
    };
  }
  return { step: "sent", text: a.overdue ? "Not started, past due date" : "Sent, not started", overdue: a.overdue };
}

export type View = "all" | "to-release" | "answering" | "not-sent";

/** The quick filters above the list. */
export const VIEWS: { key: View; label: string }[] = [
  { key: "all", label: "All" },
  { key: "to-release", label: "Report to release" },
  { key: "answering", label: "Awaiting answers" },
  { key: "not-sent", label: "No assessment sent" },
];

/** Whether a client with these two steps belongs in a quick filter. */
export function inView(view: View, pre: Step, post: Step): boolean {
  const steps = [pre.step, post.step];
  switch (view) {
    case "all":
      return true;
    case "to-release":
      return steps.includes("to-release");
    case "answering":
      return steps.some((s) => s === "sent" || s === "in-progress");
    case "not-sent":
      return steps.every((s) => s === "not-sent");
  }
}

export interface Counts {
  awaiting: number;
  toRelease: number;
  overdue: number;
}

/** The figures at the top of the page, counted over every client's pre and post assessments. */
export function countSteps(clients: { pre: Step; post: Step }[]): Counts {
  const steps = clients.flatMap((c) => [c.pre, c.post]);
  return {
    awaiting: steps.filter((s) => s.step === "sent" || s.step === "in-progress").length,
    toRelease: steps.filter((s) => s.step === "to-release").length,
    overdue: steps.filter((s) => s.overdue).length,
  };
}
