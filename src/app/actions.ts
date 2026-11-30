"use server";

import { redirect } from "next/navigation";

import { userDatabase } from "@/lib/server/supabase.ts";

/** Ends the session on this device. */
export async function signOut(): Promise<void> {
  const db = await userDatabase();
  await db.auth.signOut({ scope: "local" });
  redirect("/sign-in");
}
