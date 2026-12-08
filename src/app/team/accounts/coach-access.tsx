"use client";

// One coach or therapist's clients: a row per client, with the client's
// name and a bin to take them off (asks first; Undo for 30 seconds), then a
// list to assign another. Since 8 Dec 2026 a coach sees the whole report of
// every client assigned to them, so there are no report sections to tick.

import { useTransition } from "react";

import { assignCoachClient, putCoachClientBack, removeCoachClientNow } from "../actions.ts";
import { BinIcon, ConfirmButton, useUndo } from "../undo.tsx";

export function CoachAccess({
  coachId,
  coachName,
  assigned,
  unassigned,
}: {
  coachId: string;
  coachName: string;
  assigned: { clientId: string; name: string }[];
  unassigned: { id: string; name: string }[];
}) {
  const undo = useUndo();
  const [pending, start] = useTransition();

  return (
    <div>
      {assigned.length === 0 ? (
        <p className="mb-4 text-sm text-muted">No clients assigned.</p>
      ) : (
        <ul className="mb-6 flex flex-col">
          {assigned.map((a) => (
            <li key={a.clientId} className="flex min-h-11 items-center justify-between gap-4 border-t border-ink/10 first:border-t-0">
              <span>{a.name}</span>
              <ConfirmButton
                label={`Remove ${a.name} from ${coachName}`}
                question={`Remove ${a.name} from ${coachName}?`}
                detail={`${coachName} will no longer see ${a.name}, their results, notes or the team’s conversation about them.`}
                confirm="Remove"
                onConfirm={async () => {
                  const outcome = await removeCoachClientNow(coachId, a.clientId);
                  if (outcome?.error) return undo.say(outcome.error);
                  undo.done(`${a.name} removed from ${coachName}`, () => putCoachClientBack(coachId, a.clientId));
                }}
              >
                <BinIcon />
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      {unassigned.length > 0 && (
        <form
          action={(form) =>
            start(async () => {
              const outcome = await assignCoachClient(coachId, String(form.get("clientId") ?? ""));
              if (outcome?.error) undo.say(outcome.error);
            })
          }
          className="flex flex-wrap items-end gap-3"
        >
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Assign a client to {coachName}</span>
            <select name="clientId" required defaultValue="" className="field">
              <option value="" disabled>
                Choose a client…
              </option>
              {unassigned.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="button-quiet !py-[0.6875rem]" disabled={pending}>
            Assign
          </button>
        </form>
      )}
    </div>
  );
}
