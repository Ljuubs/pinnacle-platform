"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { PasswordField } from "../password-field.tsx";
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
    <form onSubmit={onSubmit} className="flex flex-col gap-8">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Email address</span>
        <input type="email" name="email" required autoComplete="username" className="field" />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm text-muted">Password</span>
        <PasswordField name="password" required autoComplete="current-password" />
      </label>
      {error && (
        <p role="alert" className="notice text-sm">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className="self-start button">
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
