"use server";

// Form actions for the team pages. Each one checks the caller's access level
// itself (inside the functions it calls), because actions can be called
// directly, not only from our forms; the database checks again.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  AccountError,
  assignCoach,
  createAccount,
  deleteRemovedLogin,
  removeAccess,
  resetTwoFactor,
  restoreAccess,
  sendLoginLinkTo,
  setAccessLevel,
  setOpenSections,
  unassignCoach,
} from "@/lib/server/accounts.ts";
import {
  addClient,
  addMember,
  CampaignError,
  createCohort,
  deleteEmptyClient,
  removeMember,
  sendCampaign,
  setDueDate,
  startCampaign,
} from "@/lib/server/campaigns.ts";
import { retryPendingEmails } from "@/lib/server/email.ts";
import { ReleaseError, releaseReport, sendReminder, withdrawReport } from "@/lib/server/releases.ts";
import { restoreWording, saveWording, WordingError } from "@/lib/server/wording.ts";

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
    if (error instanceof CampaignError || error instanceof ReleaseError || error instanceof WordingError) return { error: error.message };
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

export async function deleteClient(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(() => deleteEmptyClient(text(form, "clientId")));
  if (result?.error) return result;
  revalidatePath("/team");
  redirect("/team?done=client-deleted");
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
  let done: string;
  try {
    done = await createAccount({
      name: text(form, "name"),
      email: text(form, "email"),
      role: text(form, "role"),
      client: text(form, "client"),
      method: text(form, "method"),
      password: text(form, "password"),
    });
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    throw error;
  }
  revalidatePath("/team/accounts");
  return { done };
}

/** The changes on one login's page. Each says what it did, or why it could not. */
async function onLogin(form: FormData, run: (userId: string) => Promise<string>): Promise<FormResult> {
  const userId = text(form, "userId");
  try {
    const done = await run(userId);
    revalidatePath("/team/accounts");
    revalidatePath(`/team/accounts/${userId}`);
    return { done };
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    throw error;
  }
}

export async function changeAccessLevel(_previous: FormResult, form: FormData): Promise<FormResult> {
  return onLogin(form, async (id) => {
    await setAccessLevel(id, text(form, "role"));
    return text(form, "role") === "admin" ? "Now an Admin." : "Now a coach / therapist, with no clients assigned yet.";
  });
}

export async function emailLoginLink(_previous: FormResult, form: FormData): Promise<FormResult> {
  return onLogin(form, (id) => sendLoginLinkTo(id));
}

export async function resetLostTwoFactor(_previous: FormResult, form: FormData): Promise<FormResult> {
  return onLogin(form, async (id) => {
    await resetTwoFactor(id);
    return "Two-factor login reset, and every session ended. At their next sign-in they set up their authenticator app again.";
  });
}

export async function takeAwayAccess(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await onLogin(form, async (id) => {
    await removeAccess(id);
    return "removed";
  });
  // The page changes to "Give access back"; it shows what happened at the top.
  if (result?.error) return result;
  redirect(`/team/accounts/${text(form, "userId")}?done=removed`);
}

export async function giveBackAccess(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await onLogin(form, async (id) => {
    await restoreAccess(id);
    return "restored";
  });
  if (result?.error) return result;
  redirect(`/team/accounts/${text(form, "userId")}?done=restored`);
}

export async function deleteLoginForGood(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await onLogin(form, async (id) => {
    await deleteRemovedLogin(id);
    return "deleted";
  });
  if (result?.error) return result;
  revalidatePath("/team/accounts");
  redirect("/team/accounts?done=login-deleted");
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

export async function saveEmailWording(_previous: FormResult, form: FormData): Promise<FormResult> {
  const kind = text(form, "kind");
  const result = await attempt(async () => {
    await saveWording(kind, {
      subject: text(form, "subject"),
      body: text(form, "body"),
      button: text(form, "button"),
      note: text(form, "note"),
      signOff: text(form, "signOff"),
    });
    return "Saved. Every email of this kind uses the new wording from now on.";
  });
  revalidatePath("/team/emails");
  revalidatePath(`/team/emails/${kind}`);
  return result;
}

export async function restoreEmailWording(_previous: FormResult, form: FormData): Promise<FormResult> {
  const kind = text(form, "kind");
  const result = await attempt(() => restoreWording(kind));
  if (result?.error) return result;
  revalidatePath("/team/emails");
  redirect(`/team/emails/${kind}?done=restored`);
}
