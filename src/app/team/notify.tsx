"use client";

// Reminder and release controls, shown beside an assessment on team pages.

import { useActionState, useState } from "react";

import { longDate } from "@/lib/campaigns/status.ts";

import { releaseNow, remindClient, type FormResult } from "./actions.ts";
import { useUndo } from "./undo.tsx";

function SmallForm({
  action,
  label,
  fields,
  note,
  look = "link",
}: {
  action: (previous: FormResult, form: FormData) => Promise<FormResult>;
  label: string;
  fields: Record<string, string>;
  note?: string | null;
  look?: "link" | "button" | "quiet";
}) {
  const [result, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="flex flex-col gap-1">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button type="submit" disabled={pending} className={
          look === "button"
            ? "button self-start"
            : look === "quiet"
              ? "button-quiet self-start disabled:opacity-60"
              : "self-start text-sm link disabled:opacity-60"
        }>
        {pending ? "Working…" : label}
      </button>
      {result?.error && (
        <span role="alert" className="text-xs">
          {result.error}
        </span>
      )}
      {result?.done && (
        <span role="status" className="text-xs text-muted">
          {result.done}
        </span>
      )}
      {!result && note && <span className="text-xs text-muted">{note}</span>}
    </form>
  );
}

/** "Send reminder", with when the client was last invited or reminded. */
export function ReminderButton({
  assessmentId,
  lastInvitedAt,
  lastRemindedAt,
  back,
  look = "link",
  withNote = true,
}: {
  assessmentId: string;
  lastInvitedAt: string | null;
  lastRemindedAt: string | null;
  back: string;
  look?: "link" | "quiet";
  /** Show when they were last emailed under the button (the client page shows it in its own list instead). */
  withNote?: boolean;
}) {
  const note = lastRemindedAt ? `Last reminded ${longDate(lastRemindedAt)}` : lastInvitedAt ? `Invited by email ${longDate(lastInvitedAt)}` : null;
  return <SmallForm action={remindClient} label="Send reminder" fields={{ assessmentId, back }} note={withNote ? note : null} look={look} />;
}

/**
 * Admins and the client's coaches and therapists: "Release the report". It
 * happens after 30 seconds, with Undo in the bar at the foot of the page
 * meanwhile (Mike, 9 Dec 2026), because releasing emails the client.
 */
export function ReleaseButton({ assessmentId, clientName }: { assessmentId: string; back?: string; clientName: string }) {
  const undo = useUndo();
  const [waiting, setWaiting] = useState(false);
  return (
    <button
      type="button"
      className="button self-start"
      disabled={waiting}
      onClick={() => {
        setWaiting(true);
        undo.later(
          `Releasing ${clientName}’s report`,
          async () => {
            const outcome = await releaseNow(assessmentId);
            setWaiting(false);
            return outcome;
          },
          () => setWaiting(false),
        );
      }}
    >
      {waiting ? "Releasing…" : "Release the report"}
    </button>
  );
}
