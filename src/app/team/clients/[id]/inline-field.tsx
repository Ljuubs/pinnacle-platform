"use client";

// One of a client's details (name, email or phone), edited where it stands
// (Mike, 8 Dec 2026): a pencil appears on hover; a click turns the text into
// a text box. Enter or clicking away saves, Escape puts it back.

import { startTransition, useActionState, useEffect, useRef, useState } from "react";

import { saveClientField } from "../../actions.ts";

export function PencilIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M13.5 3.5l3 3L7 16H4v-3l9.5-9.5zM11.5 5.5l3 3" />
    </svg>
  );
}

function TickIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

export function InlineField({
  clientId,
  field,
  label,
  value,
  empty,
  type = "text",
  heading = false,
}: {
  clientId: string;
  field: "name" | "email" | "phone";
  /** What is being changed, for screen readers ("Email"). */
  label: string;
  value: string;
  /** Shown when there is no value yet, such as "Add a phone number". */
  empty?: string;
  type?: "text" | "email" | "tel";
  /** The client's name at the top of the page, in the headline style. */
  heading?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saved, setSaved] = useState(false);
  const [result, run, pending] = useActionState(saveClientField, null);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const display = useRef<HTMLButtonElement>(null);
  const sent = useRef<string | null>(null);
  const closing = useRef(false);

  // Once saved: back to the text, with a tick for a moment.
  useEffect(() => {
    if (!result?.done || sent.current === null) return;
    sent.current = null;
    setEditing(false);
    setSaved(true);
    const t = setTimeout(() => setSaved(false), 2200);
    return () => clearTimeout(t);
  }, [result]);

  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    }
  }, [editing]);

  const open = () => {
    closing.current = false;
    setDraft(value);
    setEditing(true);
  };
  const cancel = () => {
    closing.current = true;
    setEditing(false);
    requestAnimationFrame(() => display.current?.focus());
  };
  const save = () => {
    if (pending || closing.current) return;
    if (draft.trim() === value.trim()) return cancel();
    const data = new FormData();
    data.set("clientId", clientId);
    data.set("field", field);
    data.set("value", draft);
    sent.current = draft;
    startTransition(() => run(data));
  };

  const error = editing && result?.error ? result.error : null;

  if (editing) {
    return (
      <form
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
        className="min-w-0"
      >
        <input
          ref={input}
          name="value"
          type={type}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              cancel();
            }
          }}
          onBlur={save}
          disabled={pending}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          className={heading ? "inline-input inline-input-heading heading-1" : "inline-input"}
        />
        <p className={`mt-1.5 text-xs ${error ? "text-ink" : "text-muted"}`} role={error ? "alert" : undefined}>
          {pending ? "Saving…" : error ?? "Enter to save · Esc to cancel"}
        </p>
      </form>
    );
  }

  return (
    <button
      ref={display}
      type="button"
      onClick={open}
      aria-label={`${label}: ${value || "none"}. Change it`}
      className={`inline-edit group ${heading ? "inline-edit-heading" : ""}`}
    >
      <span className={`min-w-0 ${heading ? "heading-1" : "[overflow-wrap:anywhere]"} ${value ? "" : "text-muted"}`}>{value && type === "email" && value.includes("@") ? (
          <>
            {value.slice(0, value.indexOf("@"))}
            <wbr />
            {value.slice(value.indexOf("@"))}
          </>
        ) : (
          value || empty
        )}
      </span>
      {saved ? (
        <span className="inline-edit-saved" role="status">
          <TickIcon />
          <span className="sr-only">Saved</span>
        </span>
      ) : (
        <span className="inline-edit-pencil">
          <PencilIcon className={heading ? "h-5 w-5" : "h-4 w-4"} />
        </span>
      )}
    </button>
  );
}
