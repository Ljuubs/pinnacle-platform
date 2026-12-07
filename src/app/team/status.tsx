// How an assessment's status is shown on team pages: the report's ring
// marker, filled once submitted.

import type { Stage } from "@/lib/campaigns/status.ts";

export function StatusText({ stage }: { stage: Stage }) {
  const marker =
    stage.stage === "submitted"
      ? "marker marker-filled"
      : stage.stage === "in-progress"
        ? "marker"
        : "marker !border-muted/50";
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-2 ${stage.stage === "not-started" ? "text-muted" : ""}`}>
      <span className={`${marker} !h-2 !w-2`} aria-hidden />
      {stage.label}
      {stage.overdue && <span className="notice !pl-2 text-ink">past due date</span>}
    </span>
  );
}

const SEND_LABEL = { "not-sent": "Not sent", sent: "Sent", completed: "Completed" } as const;

/**
 * Where a client stands with one campaign, as a small coloured label with
 * words (Mike, 6 Dec 2026): Not sent, Sent or Completed. The column heading
 * says which assessment it refers to.
 */
export function SendLabel({ state, overdue = false }: { state: keyof typeof SEND_LABEL; overdue?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className={`status-label status-${state}`}>{SEND_LABEL[state]}</span>
      {overdue && <span className="text-xs text-muted">Past due date</span>}
    </span>
  );
}
