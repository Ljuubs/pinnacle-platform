"use client";

// Three steps, in the browser, straight to Supabase (as signing in is):
//  1. "Continue" uses the link, which signs the person in. An invitation is
//     first checked on the server, which swaps it for a one-time link.
//  2. If their login has two-factor switched on, they enter a code first:
//     Supabase allows a password change only after it (so a stolen email
//     alone cannot take over a team login).
//  3. They choose the new password, and go on to the right place for their
//     access level (team members without an authenticator set one up next).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { browserDatabase, friendlyAuthError, type PublicSettings } from "@/lib/browser/supabase.ts";

import { openInvitationLink } from "./actions.ts";

const input = "rounded border border-pinnacle-gray-blue/50 bg-transparent px-3 py-2";
const button = "self-start rounded bg-pinnacle-violet px-5 py-2 text-white disabled:opacity-60";

type Step = "start" | "code" | "password";

export function SetPasswordForm({
  settings,
  type,
  token,
  minPassword,
}: {
  settings: PublicSettings;
  type: "invitation" | "recovery";
  token: string;
  minPassword: number;
}) {
  const [step, setStep] = useState<Step>("start");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState<false | "used" | "failed">(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const auth = () => browserDatabase(settings).auth;

  function begin() {
    setError(null);
    startTransition(async () => {
      let tokenHash = token;
      if (type === "invitation") {
        const opened = await openInvitationLink(token);
        if ("error" in opened) return setExpired(opened.error);
        tokenHash = opened.token;
      }
      const verified = await auth().verifyOtp({ token_hash: tokenHash, type: type === "recovery" ? "recovery" : "invite" });
      if (verified.error) return setExpired(type === "invitation" ? "failed" : "used");
      const factors = await auth().mfa.listFactors();
      const totp = factors.data?.totp.find((f) => f.status === "verified");
      if (totp) {
        setFactorId(totp.id);
        setStep("code");
      } else {
        setStep("password");
      }
    });
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\s+/g, "");
    setError(null);
    startTransition(async () => {
      const { error } = await auth().mfa.challengeAndVerify({ factorId: factorId!, code });
      if (error) return setError(friendlyAuthError(error));
      setStep("password");
    });
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    setError(null);
    if (password.length < minPassword) return setError(`Please choose at least ${minPassword} characters.`);
    if (password !== String(form.get("again") ?? "")) return setError("The two passwords are not the same.");
    startTransition(async () => {
      const { error } = await auth().updateUser({ password });
      if (error) {
        if (error.code === "same_password") return setError("Please choose a password different from your current one.");
        if (error.code === "weak_password") return setError("Please choose a stronger password: longer, and not a common one.");
        return setError(friendlyAuthError(error));
      }
      router.replace("/");
      router.refresh();
    });
  }

  if (expired && type !== "recovery") {
    return (
      <p role="alert" className="text-pinnacle-gray-blue">
        {expired === "failed"
          ? "Something went wrong while opening your invitation. Please try again in a moment."
          : "This invitation has already been used, or a newer one has been sent to you. Please use the most recent invitation email, or "}
        {expired === "used" && (
          <>
            <Link href="/sign-in" className="underline underline-offset-4">
              sign in
            </Link>{" "}
            if you have already chosen your password.
          </>
        )}
      </p>
    );
  }

  if (expired) {
    return (
      <p role="alert" className="text-pinnacle-gray-blue">
        This link has expired or has already been used. Links work once, for a limited time.{" "}
        <Link href="/forgot-password" className="underline underline-offset-4">
          Ask for a new one
        </Link>
        .
      </p>
    );
  }

  if (step === "start") {
    return (
      <div className="flex flex-col gap-6">
        <p className="text-pinnacle-gray-blue">
          {type !== "recovery" ? "Welcome to Pinnacle. Press Continue to choose the password for your login." : "Press Continue to choose a new password for your login."}
        </p>
        <button type="button" onClick={begin} disabled={pending} className={button}>
          {pending ? "Checking the link…" : "Continue"}
        </button>
      </div>
    );
  }

  if (step === "code") {
    return (
      <form onSubmit={submitCode} className="flex flex-col gap-4">
        <p className="text-pinnacle-gray-blue">Your login has two-factor login switched on. Enter the 6-digit code your authenticator app shows for Pinnacle.</p>
        <label className="flex flex-col gap-2">
          <span className="text-sm text-pinnacle-gray-blue">6-digit code</span>
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required className={input} />
        </label>
        {error && (
          <p role="alert" className="text-sm">
            {error}
          </p>
        )}
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Checking…" : "Confirm"}
        </button>
        <p className="text-sm text-pinnacle-gray-blue">Lost your authenticator app? Ask a Pinnacle Admin to reset your two-factor login.</p>
      </form>
    );
  }

  return (
    <form onSubmit={submitPassword} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm text-pinnacle-gray-blue">New password (at least {minPassword} characters)</span>
        <input type="password" name="password" required minLength={minPassword} autoComplete="new-password" className={input} />
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-sm text-pinnacle-gray-blue">The same password again</span>
        <input type="password" name="again" required minLength={minPassword} autoComplete="new-password" className={input} />
      </label>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className={button}>
        {pending ? "Saving…" : "Save password"}
      </button>
    </form>
  );
}
