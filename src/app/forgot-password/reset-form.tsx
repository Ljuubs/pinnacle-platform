"use client";

import { useActionState } from "react";

import { requestReset } from "./actions.ts";

export function ResetForm() {
  const [result, action, pending] = useActionState(requestReset, null);
  if (result?.done) {
    return (
      <p role="status" className="notice text-sm text-muted">
        {result.done}
      </p>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Email address</span>
        <input type="email" name="email" required autoComplete="username" className="field" />
      </label>
      <button type="submit" disabled={pending} className="self-start button">
        {pending ? "Sending…" : "Email me a link"}
      </button>
    </form>
  );
}
