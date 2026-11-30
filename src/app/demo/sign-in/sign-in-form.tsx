"use client";

import { useActionState } from "react";

import { signIn } from "../actions.ts";

export function SignInForm() {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-pinnacle-gray-blue">Preview password</span>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          className="rounded border border-pinnacle-gray-blue/50 bg-transparent px-3 py-2"
        />
      </label>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <button type="submit" disabled={pending} className="self-start rounded bg-pinnacle-violet px-5 py-2 text-white disabled:opacity-60">
        {pending ? "Checking…" : "Enter"}
      </button>
    </form>
  );
}
