"use client";

// Small forms whose result (an error or a confirmation) is shown beside them.

import { useActionState } from "react";

import type { FormResult } from "./actions.ts";

export const field = "field";

export function ResultForm({
  action,
  submit,
  className = "flex flex-col gap-4",
  children,
}: {
  action: (previous: FormResult, form: FormData) => Promise<FormResult>;
  submit: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [result, run, pending] = useActionState(action, null);
  return (
    <form action={run} className={className}>
      {children}
      <div className="flex flex-wrap items-baseline gap-4">
        <button type="submit" disabled={pending} className="button">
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
