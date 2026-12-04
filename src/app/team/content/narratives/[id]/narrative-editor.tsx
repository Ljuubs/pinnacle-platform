"use client";

// One narrative: read as text, with an Edit button that opens the edit box.
// Save keeps the change (the server checks it again), with Undo in the bar
// for 30 seconds; Cancel puts the wording back as it was.

import { useActionState, useState } from "react";

import { LIMITS } from "@/lib/content/builder.ts";

import { useUndo } from "../../../undo.tsx";
import { putNarrativeBack, saveNarrative } from "../../actions.ts";

export function NarrativeEditor({
  libraryId,
  domainId,
  range,
  label,
  body,
}: {
  libraryId: string;
  domainId: string;
  range: number;
  label: string;
  body: string;
}) {
  const undo = useUndo();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(body);
  // Fresh wording from the server (after a save or an undo) replaces the text.
  const [base, setBase] = useState(body);
  if (base !== body) {
    setBase(body);
    if (!editing) setText(body);
  }
  const [result, run, pending] = useActionState(
    async (previous: Awaited<ReturnType<typeof saveNarrative>>, form: FormData) => {
      const before = body;
      const r = await saveNarrative(previous, form);
      if (!r?.error) {
        setEditing(false);
        if (before.trim() !== String(form.get("body") ?? "").trim()) undo.done(`${label} saved`, () => putNarrativeBack(libraryId, domainId, range, before));
        return null;
      }
      return r;
    },
    null,
  );

  if (!editing)
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="max-w-[72ch] text-sm leading-relaxed">{text || "Not written yet."}</p>
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => setEditing(true)} className="button-quiet" aria-label={`Edit ${label}`}>
            Edit
          </button>
          {result?.done && (
            <span role="status" className="text-sm text-muted">
              {result.done}
            </span>
          )}
        </div>
      </div>
    );

  return (
    <form action={run} className="flex flex-col gap-3">
      <input type="hidden" name="libraryId" value={libraryId} />
      <input type="hidden" name="domainId" value={domainId} />
      <input type="hidden" name="range" value={range} />
      <label className="flex flex-col gap-2">
        <span className="sr-only">{label}</span>
        <textarea
          name="body"
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
          rows={12}
          maxLength={LIMITS.narrative}
          required
          autoFocus
          className="field text-sm leading-relaxed"
        />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending || !text.trim()} className="button">
          {pending ? "Saving…" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => {
            setText(body);
            setEditing(false);
          }}
          className="text-sm text-muted link"
        >
          Cancel
        </button>
        {result?.error && (
          <span role="alert" className="text-sm">
            {result.error}
          </span>
        )}
      </div>
    </form>
  );
}
