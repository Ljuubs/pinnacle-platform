// Two-factor login: a 6-digit code from an authenticator app, on top of the
// password. Required for Admins and coaches; optional for clients, and once
// a client switches it on it is required for them too.

import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getSession, homeFor } from "@/lib/server/session.ts";
import { publicSettings } from "@/lib/server/supabase.ts";

import { signOut } from "../actions.ts";
import { AuthFrame } from "../frame.tsx";
import { TwoFactorForm } from "./two-factor-form.tsx";
import { Loader } from "../loader.tsx";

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
        <p className="mb-8 text-muted">Enter the 6-digit code your authenticator app shows for Pinnacle.</p>
      ) : (
        <div className="mb-8 flex flex-col gap-3 text-muted">
          <p>
            {required
              ? "Team logins need a second step: a 6-digit code from an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password."
              : "Add a second step to your login: a 6-digit code from an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password."}
          </p>
          <p>Open the app, add a new account by scanning the code below, then enter the 6 digits it shows.</p>
        </div>
      )}
      <TwoFactorForm settings={publicSettings()} mode={session.twoFactorSetUp ? "verify" : "set-up"} />
      <div className="mt-10 flex gap-6 text-sm text-muted">
        {!required && (
          <a href="/portal" className="link">
            Not now
          </a>
        )}
        <form action={signOut}>
          <button type="submit" className="link">
            Sign out
          </button>
        </form>
      </div>
    </>
  );
}

export default function TwoFactorPage() {
  return (
    <AuthFrame title="Two-factor login">
      <Suspense fallback={<Loader fullScreen={false} />}>
        <TwoFactor />
      </Suspense>
    </AuthFrame>
  );
}
