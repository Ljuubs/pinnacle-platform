"use client";

// The icons on each line of the email library (review item 14, Mike 4 Dec
// 2026). The pencil edits. An email an Admin added has a bin: it asks once,
// then deletes after 30 seconds unless Undo is pressed. A built-in email
// cannot be deleted; once changed, it has a curved arrow that puts the
// original wording back, with Undo to save the changed wording again.

import Link from "next/link";
import { useRef, useState } from "react";

import { deleteEmailNow, putEmailWordingBack, restoreEmailNow } from "../actions.ts";
import { BinIcon, ConfirmButton, UndoArrow, useUndo } from "../undo.tsx";

export function PencilIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M13.5 3.5l3 3L7 16H4v-3z" strokeLinejoin="round" />
    </svg>
  );
}

export function RowActions({
  id,
  name,
  builtIn,
  edited,
}: {
  id: string;
  name: string;
  builtIn: boolean;
  edited: boolean;
}) {
  const undo = useUndo();
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  // While a deletion waits, its line is hidden; Undo shows it again.
  const line = (hidden: boolean) => {
    const li = box.current?.closest("li");
    if (li) li.hidden = hidden;
  };

  const restore = async () => {
    setBusy(true);
    const outcome = await restoreEmailNow(id);
    setBusy(false);
    if (outcome.error) return undo.say(outcome.error);
    const before = outcome.before;
    if (!before) return undo.say("Original wording restored.");
    undo.done(`Original wording of “${name}” restored`, () => putEmailWordingBack(id, before));
  };

  const remove = () => {
    line(true);
    undo.later(
      `Deleting “${name}”`,
      async () => {
        const outcome = await deleteEmailNow(id);
        if (outcome?.error) line(false);
        return outcome;
      },
      () => line(false),
    );
  };

  return (
    <div ref={box} className="flex items-center justify-end">
      <Link href={`/team/emails/${id}`} className="icon-button" aria-label={`Edit “${name}”`} title="Edit">
        <PencilIcon />
      </Link>
      {builtIn ? (
        edited && (
          <ConfirmButton
            label={`Restore the original wording of “${name}”`}
            question={`Restore the original wording of “${name}”?`}
            detail="Your changes to this email are replaced by the wording it came with. You can undo this for 30 seconds."
            confirm="Restore"
            onConfirm={restore}
          >
            <UndoArrow />
          </ConfirmButton>
        )
      ) : (
        <ConfirmButton
          label={`Delete “${name}”`}
          question={`Delete “${name}”?`}
          detail="It is deleted after 30 seconds, with Undo until then. Emails already sent stay in the record."
          confirm="Delete"
          onConfirm={remove}
        >
          <BinIcon />
        </ConfirmButton>
      )}
      {busy && <span className="sr-only">Working…</span>}
    </div>
  );
}
