"use server";

// Notes and messages, from the coach dashboard, a client's view inside it,
// and the Messages page. Each checks the caller itself (inside the functions
// it calls); the database checks again.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { addNote, sendMessage, TeamError } from "@/lib/server/team.ts";

import type { FormResult } from "../actions.ts";

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

function refresh(form: FormData) {
  revalidatePath("/team/dashboard", "layout");
  revalidatePath("/team/coaches", "layout");
  revalidatePath("/team/messages");
  const back = text(form, "back");
  if (back.startsWith("/team/")) revalidatePath(back.split(/[?#]/)[0]);
}

async function attempt(run: () => Promise<string | void>): Promise<FormResult> {
  try {
    const done = await run();
    return done ? { done } : null;
  } catch (error) {
    if (error instanceof TeamError) return { error: error.message };
    throw error;
  }
}

/** Saves a note about a client: a subject and the note itself. */
export async function saveNote(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await addNote(text(form, "clientId"), text(form, "subject"), text(form, "body"));
    return "Note saved.";
  });
  refresh(form);
  return result;
}

/** Writes to the team about a client. */
export async function postClientMessage(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await sendMessage({ clientId: text(form, "clientId") }, text(form, "body"));
    return "Sent.";
  });
  refresh(form);
  return result;
}

/** Writes to one team member, or about a client, from the Messages page, then opens the conversation. */
export async function postMessage(_previous: FormResult, form: FormData): Promise<FormResult> {
  const to = text(form, "to");
  let conversation = "";
  const result = await attempt(async () => {
    const [kind, id] = to.split(":");
    if (kind !== "client" && kind !== "user") throw new TeamError("Choose who the message is for.");
    conversation = await sendMessage(kind === "client" ? { clientId: id } : { userId: id }, text(form, "body"));
  });
  refresh(form);
  if (result?.error) return result;
  redirect(`/team/messages?c=${conversation}`);
}
