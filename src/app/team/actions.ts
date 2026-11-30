"use server";

// Form actions for the team pages. Each one checks the caller's access level
// itself (inside the functions it calls), because actions can be called
// directly, not only from our forms; the database checks again.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AccountError, assignCoach, createAccount, setOpenSections, unassignCoach } from "@/lib/server/accounts.ts";
import { startAssessment } from "@/lib/server/assessments.ts";

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export async function newAssessment(form: FormData): Promise<void> {
  await startAssessment(text(form, "clientId"));
  revalidatePath("/team");
}

export type FormResult = { error?: string; done?: string } | null;

export async function addAccount(_previous: FormResult, form: FormData): Promise<FormResult> {
  try {
    await createAccount({
      name: text(form, "name"),
      email: text(form, "email"),
      role: text(form, "role"),
      client: text(form, "client"),
      password: text(form, "password"),
    });
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    throw error;
  }
  revalidatePath("/team/accounts");
  return { done: "Login created. Share the email address and password with them privately." };
}

export async function addCoachClient(form: FormData): Promise<void> {
  await assignCoach(text(form, "coachId"), text(form, "clientId"));
  revalidatePath("/team/accounts");
}

export async function removeCoachClient(form: FormData): Promise<void> {
  await unassignCoach(text(form, "coachId"), text(form, "clientId"));
  revalidatePath("/team/accounts");
}

export async function saveSections(form: FormData): Promise<void> {
  await setOpenSections(text(form, "coachId"), text(form, "clientId"), form.getAll("section").map(String));
  revalidatePath("/team/accounts");
  redirect("/team/accounts");
}
