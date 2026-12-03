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
