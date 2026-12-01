// How an assessment's status is shown on team pages.

import type { Stage } from "@/lib/campaigns/status.ts";

export function StatusText({ stage }: { stage: Stage }) {
  return (
    <span className={stage.stage === "submitted" ? "" : "text-pinnacle-gray-blue"}>
      {stage.label}
      {stage.overdue && <span className="ml-2 border-l-2 border-pinnacle-violet pl-2 text-pinnacle-light">past due date</span>}
    </span>
  );
}
