// Where invitation and password-reset emails lead. The token in the link is
// used only when the person presses "Continue" (some email security scanners
// open every link in an email, and would otherwise use the link up before
// the person sees it). An invitation ("type=invitation") carries Pinnacle's
// own key, which works until the password is chosen; a password reset
// carries a one-time Supabase link that works for one hour.

import Link from "next/link";
import { Suspense } from "react";

import { MIN_PASSWORD_LENGTH } from "@/lib/server/accounts.ts";
import { publicSettings } from "@/lib/server/supabase.ts";

import { SetPasswordForm } from "./set-password-form.tsx";

export const metadata = { title: "Choose your password · Pinnacle" };

async function SetPassword({ searchParams }: { searchParams: Promise<{ type?: string; token?: string }> }) {
  const { type, token } = await searchParams;
  const linkType = type === "invitation" || type === "recovery" ? type : null;
  if (!linkType || !token || !/^[A-Za-z0-9_-]{10,200}$/.test(token)) {
    return (
      <p className="text-pinnacle-gray-blue">
        This link is incomplete. Please use the whole link from your email, or{" "}
        <Link href="/forgot-password" className="underline underline-offset-4">
          ask for a new one
        </Link>
        .
      </p>
    );
  }
  return <SetPasswordForm settings={publicSettings()} type={linkType} token={token} minPassword={MIN_PASSWORD_LENGTH} />;
}

export default function SetPasswordPage({ searchParams }: PageProps<"/set-password">) {
  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 py-16">
      <p className="mb-6 text-sm uppercase tracking-[0.3em] text-pinnacle-gray-blue">Pinnacle</p>
      <h1 className="mb-8 text-3xl font-light">Choose your password</h1>
      <Suspense fallback={<p className="text-pinnacle-gray-blue">Loading…</p>}>
        <SetPassword searchParams={searchParams as Promise<{ type?: string; token?: string }>} />
      </Suspense>
    </main>
  );
}
