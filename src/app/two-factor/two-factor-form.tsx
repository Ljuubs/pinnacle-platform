"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";

import { browserDatabase, friendlyAuthError, type PublicSettings } from "@/lib/browser/supabase.ts";

interface Enrolment {
  factorId: string;
  qrCode: string;
  secret: string;
}

export function TwoFactorForm({ settings, mode }: { settings: PublicSettings; mode: "set-up" | "verify" }) {
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const started = useRef(false);

  useEffect(() => {
    // Set up only once, even when the page is drawn twice during development.
    if (started.current) return;
    started.current = true;
    const auth = browserDatabase(settings).auth;
    (async () => {
      const factors = await auth.mfa.listFactors();
      if (factors.error) return setError(friendlyAuthError(factors.error));
      if (mode === "verify") {
        const verified = factors.data.totp.find((f) => f.status === "verified");
        if (verified) setFactorId(verified.id);
        else setError("No authenticator app is set up for this login.");
        return;
      }
      // Clear away any set-up that was started and never finished, then start afresh.
      for (const f of factors.data.all.filter((f) => f.status === "unverified")) {
        await auth.mfa.unenroll({ factorId: f.id });
      }
      const enrolled = await auth.mfa.enroll({ factorType: "totp", friendlyName: "Pinnacle", issuer: "Pinnacle" });
      if (enrolled.error) return setError(friendlyAuthError(enrolled.error));
      setEnrolment({ factorId: enrolled.data.id, qrCode: enrolled.data.totp.qr_code, secret: enrolled.data.totp.secret });
      setFactorId(enrolled.data.id);
    })();
  }, [settings, mode]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId) return;
    const code = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\s+/g, "");
    setError(null);
    startTransition(async () => {
      const { error } = await browserDatabase(settings).auth.mfa.challengeAndVerify({ factorId, code });
      if (error) {
        setError(friendlyAuthError(error));
        return;
      }
      router.replace("/");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {mode === "set-up" && enrolment && (
        <div className="flex flex-col gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a generated QR code, not a site image */}
          <img src={enrolment.qrCode} alt="QR code to scan with your authenticator app" width={200} height={200} className="rounded bg-white p-2" />
          <p className="text-sm text-pinnacle-gray-blue">
            Cannot scan it? Enter this key in the app instead:{" "}
            <code className="break-all text-pinnacle-light">{enrolment.secret}</code>
          </p>
        </div>
      )}
      {mode === "set-up" && !enrolment && !error && <p className="text-pinnacle-gray-blue">Preparing…</p>}
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="text-sm text-pinnacle-gray-blue">6-digit code</span>
          <input
            name="code"
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            className="w-40 rounded border border-pinnacle-gray-blue/50 bg-transparent px-3 py-2 text-lg tracking-widest"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm">
            {error}
          </p>
        )}
        <button type="submit" disabled={pending || !factorId} className="self-start rounded bg-pinnacle-violet px-5 py-2 text-white disabled:opacity-60">
          {pending ? "Checking…" : "Continue"}
        </button>
      </form>
    </div>
  );
}
