import { connection } from "next/server";
import { Suspense } from "react";

import { demoIsOpen } from "@/lib/server/demo-access.ts";

import { SignInForm } from "./sign-in-form.tsx";

export const metadata = { title: "Preview sign-in · Pinnacle" };

// Whether the preview is open depends on a setting read when the page is
// requested, not when the site is built.
async function SignIn() {
  await connection();
  return demoIsOpen() ? (
    <SignInForm />
  ) : (
    <p className="text-pinnacle-gray-blue">The preview is closed: its password has not been set up yet.</p>
  );
}

export default function SignInPage() {
  return (
    <main className="max-w-sm">
      <h1 className="mb-6 text-3xl font-light">Preview</h1>
      <Suspense fallback={<p className="text-pinnacle-gray-blue">Loading…</p>}>
        <SignIn />
      </Suspense>
    </main>
  );
}
