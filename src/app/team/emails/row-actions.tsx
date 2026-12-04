"use client";

// The edit and delete icons on each line of the email library. Delete asks
// once, in place, before anything happens. A built-in email cannot be
// deleted; once changed, its delete icon restores the original wording.

import Link from "next/link";
import { useActionState, useState } from "react";

import { deleteEmail } from "../actions.ts";

const icon = "flex h-9 w-9 items-center justify-center transition-colors hover:bg-ink/10";

export function PencilIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M13.5 3.5l3 3L7 16H4v-3z" strokeLinejoin="round" />
    </svg>
  );
}

function BinIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6" strokeLinejoin="round" />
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
  const [asking, setAsking] = useState(false);
  const [result, run, pending] = useActionState(deleteEmail, null);
  const canDelete = !builtIn || edited;
  const question = builtIn ? `Restore the original wording of “${name}”?` : `Delete “${name}”?`;

  if (asking)
    return (
      <form action={run} className="flex flex-wrap items-center justify-end gap-3 text-sm">
        <input type="hidden" name="id" value={id} />
        <span>{question}</span>
        <button type="submit" disabled={pending} className="link">
          {pending ? "Working…" : builtIn ? "Restore" : "Delete"}
        </button>
        <button type="button" onClick={() => setAsking(false)} className="text-muted link">
          Cancel
        </button>
        {result?.error && (
          <span role="alert" className="basis-full text-right">
            {result.error}
          </span>
        )}
      </form>
    );

  return (
    <div className="flex items-center justify-end">
      <Link href={`/team/emails/${id}`} className={icon} aria-label={`Edit “${name}”`} title="Edit">
        <PencilIcon />
      </Link>
      {canDelete ? (
        <button
          type="button"
          onClick={() => setAsking(true)}
          className={icon}
          aria-label={builtIn ? `Restore the original wording of “${name}”` : `Delete “${name}”`}
          title={builtIn ? "Restore the original wording" : "Delete"}
        >
          <BinIcon />
        </button>
      ) : (
        <span
          className={`${icon} cursor-not-allowed text-muted/40 hover:bg-transparent`}
          title="The platform sends this email itself, so it cannot be deleted. Its wording can be changed."
          aria-hidden
        >
          <BinIcon />
        </span>
      )}
    </div>
  );
}
