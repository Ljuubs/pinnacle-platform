"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { browserDatabase, friendlyAuthError, type PublicSettings } from "@/lib/browser/supabase.ts";

export function SignInForm({ settings }: { settings: PublicSettings }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const { error } = await browserDatabase(settings).auth.signInWithPassword({
        email: String(form.get("email") ?? "").trim(),
        password: String(form.get("password") ?? ""),
      });
      if (error) {
        setError(friendlyAuthError(error));
        return;
      }
      // The front door sends them on to the right place for their access level.
      router.replace("/");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-pinnacle-gray-blue">Email address</span>
        <input type="email" name="email" required autoComplete="username" className="rounded border border-pinnacle-gray-blue/50 bg-transparent px-3 py-2" />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm text-pinnacle-gray-blue">Password</span>
        <input type="password" name="password" required autoComplete="current-password" className="rounded border border-pinnacle-gray-blue/50 bg-transparent px-3 py-2" />
      </label>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className="self-start rounded bg-pinnacle-violet px-5 py-2 text-white disabled:opacity-60">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
