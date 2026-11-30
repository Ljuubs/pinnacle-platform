// Two-factor login: a 6-digit code from an authenticator app, on top of the
// password. Required for Admins and coaches; optional for clients, and once
// a client switches it on it is required for them too.

import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getSession, homeFor } from "@/lib/server/session.ts";
import { publicSettings } from "@/lib/server/supabase.ts";

import { signOut } from "../actions.ts";
import { TwoFactorForm } from "./two-factor-form.tsx";

export const metadata = { title: "Two-factor login · Pinnacle" };

async function TwoFactor() {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  if (!session.role) redirect(homeFor(session));
  // Already passed in this session: nothing to do here.
  if (session.twoFactorPassed) redirect(homeFor(session));
  const required = session.role !== "client" || session.twoFactorSetUp;
  return (
    <>
      {session.twoFactorSetUp ? (
        <p className="mb-8 text-pinnacle-gray-blue">Enter the 6-digit code your authenticator app shows for Pinnacle.</p>
      ) : (
        <div className="mb-8 flex flex-col gap-3 text-pinnacle-gray-blue">
          <p>
            {required
              ? "Team logins need a second step: a 6-digit code from an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password."
              : "Add a second step to your login: a 6-digit code from an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password."}
          </p>
          <p>Open the app, add a new account by scanning the code below, then enter the 6 digits it shows.</p>
        </div>
      )}
      <TwoFactorForm settings={publicSettings()} mode={session.twoFactorSetUp ? "verify" : "set-up"} />
      <div className="mt-10 flex gap-6 text-sm text-pinnacle-gray-blue">
        {!required && (
          <a href="/portal" className="underline underline-offset-4">
            Not now
          </a>
        )}
        <form action={signOut}>
          <button type="submit" className="underline underline-offset-4">
            Sign out
          </button>
        </form>
      </div>
    </>
  );
}

export default function TwoFactorPage() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-16">
      <p className="mb-6 text-sm uppercase tracking-[0.3em] text-pinnacle-gray-blue">Pinnacle</p>
      <h1 className="mb-6 text-3xl font-light">Two-factor login</h1>
      <Suspense fallback={<p className="text-pinnacle-gray-blue">Loading…</p>}>
        <TwoFactor />
      </Suspense>
    </main>
  );
}
