import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getSession, homeFor } from "@/lib/server/session.ts";
import { publicSettings } from "@/lib/server/supabase.ts";

import { SignInForm } from "./sign-in-form.tsx";

export const metadata = { title: "Sign in · Pinnacle" };

async function SignIn({ searchParams }: { searchParams: Promise<{ idle?: string }> }) {
  const session = await getSession();
  if (session) redirect(homeFor(session));
  const { idle } = await searchParams;
  return (
    <>
      {idle && (
        <p className="mb-6 border-l-2 border-pinnacle-violet pl-3 text-sm text-pinnacle-gray-blue">
          You were signed out after a period without activity.
        </p>
      )}
      <SignInForm settings={publicSettings()} />
      <p className="mt-10 text-sm">
        <Link href="/forgot-password" className="text-pinnacle-gray-blue underline underline-offset-4">
          Forgotten your password?
        </Link>
      </p>
    </>
  );
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 py-16">
      <p className="mb-6 text-sm uppercase tracking-[0.3em] text-pinnacle-gray-blue">Pinnacle</p>
      <h1 className="mb-8 text-3xl font-light">Sign in</h1>
      <Suspense fallback={<p className="text-pinnacle-gray-blue">Loading…</p>}>
        <SignIn searchParams={searchParams as Promise<{ idle?: string }>} />
      </Suspense>
    </main>
  );
}
