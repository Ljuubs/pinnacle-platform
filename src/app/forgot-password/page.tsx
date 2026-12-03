// "Forgotten your password?", for anyone signed out.

import Link from "next/link";

import { ResetForm } from "./reset-form.tsx";

export const metadata = { title: "Forgotten password · Pinnacle" };

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 py-16">
      <p className="mb-6 text-sm uppercase tracking-[0.3em] text-pinnacle-gray-blue">Pinnacle</p>
      <h1 className="mb-6 text-3xl font-light">Forgotten your password?</h1>
      <p className="mb-8 text-pinnacle-gray-blue">Enter the email address you sign in with, and we will email you a link to choose a new password.</p>
      <ResetForm />
      <p className="mt-10 text-sm">
        <Link href="/sign-in" className="text-pinnacle-gray-blue underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </main>
  );
}
