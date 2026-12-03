// "Forgotten your password?", for anyone signed out.

import Link from "next/link";

import { AuthFrame } from "../frame.tsx";
import { ResetForm } from "./reset-form.tsx";

export const metadata = { title: "Forgotten password · Pinnacle" };

export default function ForgotPasswordPage() {
  return (
    <AuthFrame title="Forgotten your password?">
      <p className="mb-12 text-muted">Enter the email address you sign in with, and we will email you a link to choose a new password.</p>
      <ResetForm />
      <p className="mt-10 text-sm">
        <Link href="/sign-in" className="text-muted link">
          Back to sign in
        </Link>
      </p>
    </AuthFrame>
  );
}
