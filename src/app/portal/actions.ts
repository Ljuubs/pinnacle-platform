"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AnswerError } from "@/lib/scoring/index.ts";
import { submitSurvey } from "@/lib/server/assessments.ts";

export type SubmitResult = { error: string } | undefined;

export async function submitAnswers(id: string, form: FormData): Promise<SubmitResult> {
  try {
    await submitSurvey(id, form);
  } catch (error) {
    // Answer problems go back to the form; anything else is a real fault.
    if (error instanceof AnswerError) {
      return { error: "Please answer every statement before submitting." };
    }
    throw error;
  }
  revalidatePath("/portal");
  redirect("/portal?submitted=1");
}
