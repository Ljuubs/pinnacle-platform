"use client";

// Buttons whose change can be undone from the bar at the foot of the page
// (Mike, 4 Dec 2026). See undo.tsx.

import { useState } from "react";

import { giveAccessBack, putMemberBack, removeAccessNow, removeMemberNow, withdrawNow } from "./actions.ts";
import { BinIcon, ConfirmButton, useUndo } from "./undo.tsx";

/** "Withdraw from the client": happens after 30 seconds, unless Undo is pressed. */
export function WithdrawButton({ releaseId, clientName }: { releaseId: string; clientName: string }) {
  const undo = useUndo();
  const [waiting, setWaiting] = useState(false);
  return (
    <button
      type="button"
      className="button-risky"
      disabled={waiting}
      onClick={() => {
        setWaiting(true);
        undo.later(`Withdrawing ${clientName}’s report`, async () => {
          const outcome = await withdrawNow(releaseId);
          setWaiting(false);
          return outcome;
        });
        // If Undo is pressed, the button comes back after the bar closes.
        setTimeout(() => setWaiting(false), 31_000);
      }}
    >
      {waiting ? "Withdrawing…" : "Withdraw from the client"}
    </button>
  );
}

/** The bin beside a cohort member: "Are you sure?", then Undo for 30 seconds. */
export function RemoveMemberButton({ cohortId, clientId, clientName }: { cohortId: string; clientId: string; clientName: string }) {
  const undo = useUndo();
  return (
    <ConfirmButton
      label={`Remove ${clientName} from this cohort`}
      question={`Remove ${clientName} from this cohort?`}
      detail="Assessments already sent to them stay as they are."
      confirm="Remove"
      onConfirm={async () => {
        const outcome = await removeMemberNow(cohortId, clientId);
        if (outcome?.error) return undo.say(outcome.error);
        undo.done(`${clientName} removed from the cohort`, () => putMemberBack(cohortId, clientId));
      }}
    >
      <BinIcon />
    </ConfirmButton>
  );
}

/** "Remove access", with its tick box; Undo gives access back (and a coach's clients) for 30 seconds. */
export function RemoveAccessForm({ userId, name }: { userId: string; name: string }) {
  const undo = useUndo();
  const [pending, setPending] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      action={async () => {
        setPending(true);
        const outcome = await removeAccessNow(userId);
        setPending(false);
        if (outcome && "error" in outcome && outcome.error) return undo.say(outcome.error);
        const assignments = outcome && "assignments" in outcome ? (outcome.assignments ?? []) : [];
        undo.done(`${name}’s access removed`, () => giveAccessBack(userId, assignments));
      }}
    >
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="confirm" required /> Remove {name}’s access
      </label>
      <button type="submit" disabled={pending} className="button-risky self-start">
        {pending ? "Working…" : "Remove access"}
      </button>
    </form>
  );
}
