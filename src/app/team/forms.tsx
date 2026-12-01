"use client";

// Small forms whose result (an error or a confirmation) is shown beside them.

import { useActionState } from "react";

import type { FormResult } from "./actions.ts";

export const field = "rounded border border-pinnacle-gray-blue/50 bg-black px-3 py-2";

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
        <button type="submit" disabled={pending} className="rounded bg-pinnacle-violet px-5 py-2 text-white disabled:opacity-60">
          {pending ? "Working…" : submit}
        </button>
        {result?.error && (
          <p role="alert" className="text-sm">
            {result.error}
          </p>
        )}
        {result?.done && (
          <p role="status" className="text-sm text-pinnacle-gray-blue">
            {result.done}
          </p>
        )}
      </div>
    </form>
  );
}
