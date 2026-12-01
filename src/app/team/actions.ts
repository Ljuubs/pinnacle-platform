"use server";

// Form actions for the team pages. Each one checks the caller's access level
// itself (inside the functions it calls), because actions can be called
// directly, not only from our forms; the database checks again.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { AccountError, assignCoach, createAccount, setOpenSections, unassignCoach } from "@/lib/server/accounts.ts";
import {
  addClient,
  addMember,
  CampaignError,
  createCohort,
  removeMember,
  sendCampaign,
  setDueDate,
  startCampaign,
} from "@/lib/server/campaigns.ts";
import { retryPendingEmails } from "@/lib/server/email.ts";
import { ReleaseError, releaseReport, sendReminder, withdrawReport } from "@/lib/server/releases.ts";

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

export type FormResult = { error?: string; done?: string } | null;

/** Runs a change; a problem with what was typed goes back to the form, anything else is a real fault. */
async function attempt(run: () => Promise<string | void>): Promise<FormResult> {
  try {
    const done = await run();
    return done ? { done } : null;
  } catch (error) {
    if (error instanceof CampaignError || error instanceof ReleaseError) return { error: error.message };
    throw error;
  }
}

export async function newClient(_previous: FormResult, form: FormData): Promise<FormResult> {
  let created = "";
  const result = await attempt(async () => {
    created = await addClient(text(form, "name"));
  });
  if (result?.error) return result;
  revalidatePath("/team");
  redirect(`/team/clients/${created}`);
}

export async function newCohort(_previous: FormResult, form: FormData): Promise<FormResult> {
  let created = "";
  const result = await attempt(async () => {
    created = await createCohort({ name: text(form, "name"), startsOn: text(form, "startsOn"), endsOn: text(form, "endsOn") });
  });
  if (result?.error) return result;
  revalidatePath("/team/cohorts");
  redirect(`/team/cohorts/${created}`);
}

export async function addCohortMember(form: FormData): Promise<void> {
  const cohortId = text(form, "cohortId");
  await addMember(cohortId, text(form, "clientId"));
  revalidatePath(`/team/cohorts/${cohortId}`);
}

export async function removeCohortMember(form: FormData): Promise<void> {
  const cohortId = text(form, "cohortId");
  await removeMember(cohortId, text(form, "clientId"));
  revalidatePath(`/team/cohorts/${cohortId}`);
}

export async function newCampaign(_previous: FormResult, form: FormData): Promise<FormResult> {
  const cohortId = text(form, "cohortId");
  const result = await attempt(async () => {
    const sent = await startCampaign({
      cohortId,
      kind: text(form, "kind"),
      questionSetId: text(form, "questionSetId"),
      dueOn: text(form, "dueOn"),
    });
    return `Campaign started and sent to ${sent} ${sent === 1 ? "client" : "clients"}.`;
  });
  revalidatePath(`/team/cohorts/${cohortId}`);
  return result;
}

export async function sendToNewMembers(form: FormData): Promise<void> {
  await sendCampaign(text(form, "campaignId"));
  revalidatePath(`/team/cohorts/${text(form, "cohortId")}`);
}

export async function changeDueDate(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await setDueDate(text(form, "campaignId"), text(form, "dueOn"));
    return "Due date saved.";
  });
  revalidatePath(`/team/cohorts/${text(form, "cohortId")}`);
  return result;
}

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

// ---------------------------------------------------------------- release and notifications (step 6)

/** Pages that show an assessment's status, refreshed after a change. */
function refreshStatusPages(form: FormData) {
  revalidatePath("/team");
  revalidatePath("/team/cohorts", "layout");
  revalidatePath("/team/clients", "layout");
  revalidatePath("/team/report", "layout");
  const back = text(form, "back");
  if (back.startsWith("/team/")) revalidatePath(back);
}

export async function remindClient(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await sendReminder(text(form, "assessmentId"));
    return "Reminder sent.";
  });
  refreshStatusPages(form);
  return result;
}

export async function releaseToClient(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    await releaseReport(text(form, "assessmentId"));
    return "Released. The client can now read this report in their portal.";
  });
  refreshStatusPages(form);
  return result;
}

export async function withdrawRelease(form: FormData): Promise<void> {
  await withdrawReport(text(form, "releaseId"));
  refreshStatusPages(form);
}

export async function sendWaitingEmails(): Promise<FormResult> {
  const r = await retryPendingEmails();
  revalidatePath("/team/emails");
  if (!r.configured) return { error: "The email service is not set up yet, so nothing was sent." };
  return { done: `Sent ${r.sent}, held ${r.held}, failed ${r.failed}.` };
}
