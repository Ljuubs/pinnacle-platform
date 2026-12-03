"use server";

import { redeemInvitation } from "@/lib/server/login-emails.ts";

/**
 * Turns a still-good invitation into a one-time Supabase link the browser
 * uses at once. Null when the invitation has been used, replaced by a newer
 * one, or the login's access has been removed.
 */
export async function openInvitationLink(key: string): Promise<{ token: string } | { error: "used" | "failed" }> {
  try {
    const token = await redeemInvitation(String(key));
    return token ? { token } : { error: "used" };
  } catch {
    return { error: "failed" };
  }
}
