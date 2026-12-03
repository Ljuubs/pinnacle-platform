import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getSession, homeFor } from "@/lib/server/session.ts";
import { publicSettings } from "@/lib/server/supabase.ts";

import { AuthFrame } from "../frame.tsx";
import { SignInForm } from "./sign-in-form.tsx";
import { Loader } from "../loader.tsx";

export const metadata = { title: "Sign in · Pinnacle" };

async function SignIn({ searchParams }: { searchParams: Promise<{ idle?: string }> }) {
  const session = await getSession();
  if (session) redirect(homeFor(session));
  const { idle } = await searchParams;
  return (
    <>
      {idle && (
        <p className="mb-8 notice text-sm text-muted">
          You were signed out after a period without activity.
        </p>
      )}
      <SignInForm settings={publicSettings()} />
      <p className="mt-10 text-sm">
        <Link href="/forgot-password" className="text-muted link">
          Forgotten your password?
        </Link>
      </p>
    </>
  );
}

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <AuthFrame title="Sign in">
      <p className="mb-12 text-muted">Welcome. Your assessments and reports are here.</p>
      <Suspense fallback={<Loader fullScreen={false} />}>
        <SignIn searchParams={searchParams as Promise<{ idle?: string }>} />
      </Suspense>
    </AuthFrame>
  );
}
