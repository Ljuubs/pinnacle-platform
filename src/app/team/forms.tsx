"use client";

// Small forms whose result (an error or a confirmation) is shown beside them.

import { startTransition, useActionState, useEffect, useRef } from "react";

import type { FormResult } from "./actions.ts";

export const field = "field";

export function ResultForm({
  action,
  submit,
  className = "flex flex-col gap-4",
  look = "main",
  keep = false,
  children,
}: {
  action: (previous: FormResult, form: FormData) => Promise<FormResult>;
  submit: string;
  className?: string;
  /** "risky": an outlined button, for changes that reset or remove (review item 6). */
  look?: "main" | "risky" | "quiet";
  /** Keep what was typed after sending (a form action otherwise clears the fields), for editing forms. */
  keep?: boolean;
  children: React.ReactNode;
}) {
  const [result, run, pending] = useActionState(action, null);
  const form = useRef<HTMLFormElement>(null);
  // A form in a dialog (such as "Edit details") closes once it has been saved.
  useEffect(() => {
    if (result?.done) form.current?.closest("dialog")?.close();
  }, [result]);
  return (
    <form
      ref={form}
      action={keep ? undefined : run}
      onSubmit={
        keep
          ? (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              startTransition(() => run(form));
            }
          : undefined
      }
      className={className}
    >
      {children}
      <div className="flex flex-wrap items-baseline gap-4">
        <button type="submit" disabled={pending} className={look === "risky" ? "button-risky" : look === "quiet" ? "button-quiet !py-[0.6875rem]" : "button"}>
          {pending ? "Working…" : submit}
        </button>
        {result?.error && (
          <p role="alert" className="text-sm">
            {result.error}
          </p>
        )}
        {result?.done && (
          <p role="status" className="text-sm text-muted">
            {result.done}
          </p>
        )}
      </div>
    </form>
  );
}
