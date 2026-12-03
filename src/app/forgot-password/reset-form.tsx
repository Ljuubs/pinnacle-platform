"use client";

import { useActionState } from "react";

import { requestReset } from "./actions.ts";

export function ResetForm() {
  const [result, action, pending] = useActionState(requestReset, null);
  if (result?.done) {
    return (
      <p role="status" className="border-l-2 border-pinnacle-violet pl-3 text-sm text-pinnacle-gray-blue">
        {result.done}
      </p>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-pinnacle-gray-blue">Email address</span>
        <input type="email" name="email" required autoComplete="username" className="rounded border border-pinnacle-gray-blue/50 bg-transparent px-3 py-2" />
      </label>
      <button type="submit" disabled={pending} className="self-start rounded bg-pinnacle-violet px-5 py-2 text-white disabled:opacity-60">
        {pending ? "Sending…" : "Email me a link"}
      </button>
    </form>
  );
}
