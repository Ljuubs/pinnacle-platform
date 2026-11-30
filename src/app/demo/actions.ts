"use server";

// Form actions for the demo pages. Each one checks demo access itself (inside
// the functions it calls), because actions can be called directly, not only
// from our forms.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AnswerError } from "@/lib/scoring/index.ts";
import { startAssessment, submitSurvey } from "@/lib/server/assessments.ts";
import { signInToDemo, signOutOfDemo } from "@/lib/server/demo-access.ts";

export async function signIn(_previous: string | null, form: FormData): Promise<string | null> {
  const given = form.get("password");
  if (typeof given !== "string" || !(await signInToDemo(given))) {
    return "That password is not right.";
  }
  redirect("/demo");
}

export async function signOut(): Promise<void> {
  await signOutOfDemo();
  redirect("/demo/sign-in");
}

export async function newAssessment(form: FormData): Promise<void> {
  const clientId = form.get("clientId");
  if (typeof clientId !== "string") throw new Error("No client chosen.");
  const id = await startAssessment(clientId);
  revalidatePath("/demo");
  redirect(`/demo/survey/${id}`);
}

export type SubmitResult = { error: string } | undefined;

export async function submitAnswers(id: string, form: FormData): Promise<SubmitResult> {
  try {
    await submitSurvey(id, form);
  } catch (error) {
    // Answer problems go back to the form; anything else is a real fault.
    if (error instanceof AnswerError) {
      return { error: "Please answer every question before submitting." };
    }
    throw error;
  }
  revalidatePath("/demo");
  redirect(`/demo/report/${id}`);
}
