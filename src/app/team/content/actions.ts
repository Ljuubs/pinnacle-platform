"use server";

// Form actions for the builders (build step 8). Each one checks for an Admin
// itself (inside the functions it calls), and the database checks again.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { ContentError } from "@/lib/content/builder.ts";
import {
  addQuestion,
  createLibraryDraft,
  createQuestionSetDraft,
  deleteLibraryDraft,
  deleteQuestionSetDraft,
  moveQuestion,
  publishLibrary,
  publishQuestionSet,
  removeQuestion,
  renameDomain,
  updateNarrative,
  updateQuestion,
  chooseLibrary,
} from "@/lib/server/builders.ts";

import type { FormResult } from "../actions.ts";

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function attempt(run: () => Promise<string | void>): Promise<FormResult> {
  try {
    const message = await run();
    return message ? { done: message } : null;
  } catch (error) {
    if (error instanceof ContentError) return { error: error.message };
    throw error;
  }
}

const refresh = () => revalidatePath("/team/content", "layout");

// ---------------------------------------------------------------- question sets

export async function newQuestionSetDraft(_previous: FormResult, form: FormData): Promise<FormResult> {
  let created = "";
  const result = await attempt(async () => {
    created = await createQuestionSetDraft(text(form, "sourceId"));
  });
  if (result?.error) return result;
  refresh();
  redirect(`/team/content/questions/${created}`);
}

export async function makeQuestionSetLive(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await publishQuestionSet(text(form, "setId"));
    return "Live. It can now be chosen when setting up a cohort's pre-program campaign.";
  });
  refresh();
  return result;
}

export async function saveQuestion(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await updateQuestion(text(form, "questionId"), {
      text: text(form, "text"),
      domainId: text(form, "domainId"),
      reverseScored: form.get("reverseScored") === "on",
    });
    return "Saved.";
  });
  refresh();
  return result;
}

export async function newQuestion(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await addQuestion(text(form, "setId"), text(form, "domainId"), text(form, "text"));
    return "Question added at the end of its domain.";
  });
  refresh();
  return result;
}

export async function dropQuestion(form: FormData): Promise<void> {
  await removeQuestion(text(form, "questionId"));
  refresh();
}

export async function shiftQuestion(form: FormData): Promise<void> {
  await moveQuestion(text(form, "questionId"), text(form, "direction") === "up" ? -1 : 1);
  refresh();
}

export async function discardQuestionSetDraft(form: FormData): Promise<void> {
  await deleteQuestionSetDraft(text(form, "setId"));
  refresh();
  redirect("/team/content");
}

// ---------------------------------------------------------------- narrative libraries

export async function newLibraryDraft(_previous: FormResult, form: FormData): Promise<FormResult> {
  let created = "";
  const result = await attempt(async () => {
    created = await createLibraryDraft(text(form, "sourceId"), text(form, "version"));
  });
  if (result?.error) return result;
  refresh();
  redirect(`/team/content/narratives/${created}`);
}

export async function saveNarrative(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await updateNarrative(text(form, "libraryId"), text(form, "domainId"), Number(text(form, "range")), text(form, "body"));
    return "Saved.";
  });
  refresh();
  return result;
}

/** Undo after saving a narrative: saves the wording it replaced. */
export async function putNarrativeBack(libraryId: string, domainId: string, range: number, body: string): Promise<FormResult> {
  const result = await attempt(() => updateNarrative(libraryId, domainId, range, body));
  refresh();
  return result;
}

export async function publishAndUse(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await publishLibrary(text(form, "libraryId"));
    return "Published. Every report not yet released now uses this library.";
  });
  refresh();
  revalidatePath("/team/report", "layout");
  return result;
}

export async function useForReports(form: FormData): Promise<void> {
  await chooseLibrary(text(form, "libraryId"));
  refresh();
  revalidatePath("/team/report", "layout");
}

export async function discardLibraryDraft(form: FormData): Promise<void> {
  await deleteLibraryDraft(text(form, "libraryId"));
  refresh();
  redirect("/team/content");
}

// ---------------------------------------------------------------- domains

export async function saveDomainName(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await renameDomain(text(form, "domainId"), text(form, "name"));
    return "Renamed.";
  });
  refresh();
  return result;
}
