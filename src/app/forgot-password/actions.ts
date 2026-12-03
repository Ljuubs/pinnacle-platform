"use server";

// "Forgotten your password?": anyone signed out can ask for a reset link for
// their own address. The answer is always the same, whether or not the
// address has a login, so the form cannot be used to find out who does.
// The database limits how often this can be asked (3 an hour per address,
// 30 an hour in all) and decides whom to send to; see the team management
// migration.

import { sendLoginLink } from "@/lib/server/login-emails.ts";
import { selfServiceReset } from "@/lib/server/supabase.ts";

type ResetResult = { done: string } | null;

const RESET_DONE =
  "If that address has a Pinnacle login, a link to choose a new password is on its way. It works once, for one hour. If nothing arrives within a few minutes, please check your junk folder or ask the Pinnacle team.";

export async function requestReset(_previous: ResetResult, form: FormData): Promise<ResetResult> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (email.length > 3 && email.length <= 254 && email.includes("@")) {
    try {
      const reset = selfServiceReset();
      const record = await reset.request(email);
      if (record) {
        const outcome = await sendLoginLink({ kind: "password_reset", linkType: "recovery", email, toName: "", recordId: record.id });
        await reset.finish(record.id, outcome.status, outcome.note);
      }
    } catch (error) {
      // Recorded for the team; the visitor sees the same answer either way.
      console.error(`Password reset request failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { done: RESET_DONE };
}
