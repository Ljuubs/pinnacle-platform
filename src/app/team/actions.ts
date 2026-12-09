"use server";

// Form actions for the team pages. Each one checks the caller's access level
// itself (inside the functions it calls), because actions can be called
// directly, not only from our forms; the database checks again.

import { revalidatePath } from "next/cache";

import type { Template } from "@/lib/email/templates.ts";
import { redirect } from "next/navigation";

import {
  AccountError,
  assignCoach,
  createAccount,
  deleteRemovedLogin,
  listAccounts,
  removeAccess,
  resetTwoFactor,
  restoreAccess,
  sendLoginLinkTo,
  setAccessLevel,
  unassignCoach,
} from "@/lib/server/accounts.ts";
import {
  addClient,
  addMember,
  CampaignError,
  createCohort,
  deleteEmptyClient,
  updateClientDetails,
  updateClientField,
  removeMember,
  sendCampaignTo,
  setDueDate,
  startCampaign,
} from "@/lib/server/campaigns.ts";
import { retryPendingEmails } from "@/lib/server/email.ts";
import { ReleaseError, releaseReport, sendReminder, withdrawReport } from "@/lib/server/releases.ts";
import {
  deleteLibraryEmail,
  LibraryError,
  putBuiltInEmailBack,
  restoreBuiltInEmail,
  saveLibraryEmail,
  uploadEmailFile,
  sendLibraryEmail,
} from "@/lib/server/library.ts";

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
    if (error instanceof CampaignError || error instanceof ReleaseError || error instanceof LibraryError)
      return { error: error.message };
    throw error;
  }
}

const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE_SHAPE = /^\+?[0-9][0-9 ().-]{4,29}$/;

/**
 * Adds a client, with their email and phone if given, and (if ticked) emails
 * them a login invitation, so a client can be fully set up in one form.
 */
export async function newClient(_previous: FormResult, form: FormData): Promise<FormResult> {
  const name = text(form, "name").trim();
  const email = text(form, "email").trim().toLowerCase();
  const phone = text(form, "phone").trim();
  const invite = text(form, "invite") === "on";
  if (email && !EMAIL_SHAPE.test(email)) return { error: "That email address does not look right." };
  if (phone && !PHONE_SHAPE.test(phone))
    return { error: "Please give the phone number in digits, starting with + and the country code." };
  if (invite && !email) return { error: "Add their email address to send a login invitation." };

  let created = "";
  const result = await attempt(async () => {
    created = await addClient(name);
    if (email || phone) await updateClientDetails(created, { name, email, phone });
  });
  if (result?.error) return result;
  let outcome = "added";
  if (invite) {
    try {
      const said = await createAccount({ name, email, role: "client", client: created, method: "invite", password: "" });
      outcome = /not sent/.test(said) ? "added-invite-held" : "added-invited";
    } catch (error) {
      if (!(error instanceof AccountError)) throw error;
      outcome = "invite-failed";
    }
  }
  revalidatePath("/team");
  revalidatePath("/team/accounts");
  redirect(`/team/clients/${created}?done=${outcome}`);
}

/** Emails an existing client a login invitation, to the email in their details. */
export async function inviteClient(_previous: FormResult, form: FormData): Promise<FormResult> {
  const clientId = text(form, "clientId");
  let said: string;
  try {
    said = await createAccount({
      name: text(form, "name"),
      email: text(form, "email"),
      role: "client",
      client: clientId,
      method: "invite",
      password: "",
    });
  } catch (error) {
    if (error instanceof AccountError) return { error: error.message };
    throw error;
  }
  revalidatePath("/team/accounts");
  revalidatePath("/team");
  redirect(`/team/clients/${clientId}?done=${/not sent/.test(said) ? "invite-held" : "invited"}`);
}

export async function saveClientDetails(_previous: FormResult, form: FormData): Promise<FormResult> {
  const clientId = text(form, "clientId");
  const result = await attempt(async () => {
    await updateClientDetails(clientId, { name: text(form, "name"), email: text(form, "email"), phone: text(form, "phone") });
    return "Saved.";
  });
  if (result?.error) return result;
  revalidatePath(`/team/clients/${clientId}`);
  revalidatePath("/team");
  return result;
}

/** Editing one detail in place on the client page. */
export async function saveClientField(_previous: FormResult, form: FormData): Promise<FormResult> {
  const clientId = text(form, "clientId");
  const field = text(form, "field");
  // The email changes only in User access, with the login (Mike, 9 Dec 2026).
  if (field !== "name" && field !== "phone") return { error: "That detail cannot be changed here." };
  const result = await attempt(async () => {
    await updateClientField(clientId, field, text(form, "value"));
    return "Saved.";
  });
  if (result?.error) return result;
  revalidatePath(`/team/clients/${clientId}`);
  revalidatePath("/team");
  return result;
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
    created = await createCohort({
      name: text(form, "name"),
      startsOn: text(form, "startsOn"),
      endsOn: text(form, "endsOn"),
    });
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


export async function newCampaign(_previous: FormResult, form: FormData): Promise<FormResult> {
  const cohortId = text(form, "cohortId");
  const result = await attempt(async () => {
    await startCampaign({
      cohortId,
      kind: text(form, "kind"),
      questionSetId: text(form, "questionSetId"),
      dueOn: text(form, "dueOn"),
    });
    return "Campaign set up. Tick the clients to send it to.";
  });
  revalidatePath(`/team/cohorts/${cohortId}`);
  return result;
}

const clients = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

/** Sends a campaign to the ticked clients (cohort page). */
export async function sendToChosen(_previous: FormResult, form: FormData): Promise<FormResult> {
  const cohortId = text(form, "cohortId");
  const result = await attempt(async () => {
    const ids = form.getAll("clientId").filter((v): v is string => typeof v === "string");
    const r = await sendCampaignTo(text(form, "campaignId"), ids);
    const parts = [
      r.sent > 0 ? `Sent to ${clients(r.sent)}.` : "",
      r.reminded > 0 ? `Reminder sent to ${clients(r.reminded)}.` : "",
      r.skipped > 0
        ? `${clients(r.skipped)} left alone: already submitted, reminded in the last 24 hours, or no login yet.`
        : "",
    ].filter(Boolean);
    return parts.join(" ") || "Nothing was sent.";
  });
  revalidatePath(`/team/cohorts/${cohortId}`);
  return result;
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
    const level = text(form, "role");
    await setAccessLevel(id, level);
    return level === "admin" ? "Now an Admin." : level === "therapist" ? "Now a Therapist." : "Now a Coach.";
  });
}

/** A client's email, from their login in User access: the client record and the login change together. */
export async function changeClientEmail(_previous: FormResult, form: FormData): Promise<FormResult> {
  const clientId = text(form, "clientId");
  const email = text(form, "email").trim().toLowerCase();
  if (!EMAIL_SHAPE.test(email)) return { error: "Please give a valid email address." };
  const result = await attempt(async () => {
    await updateClientField(clientId, "email", email);
    return `Saved. They now sign in with ${email}, and emails go there.`;
  });
  if (result?.error) return result;
  revalidatePath(`/team/accounts/${text(form, "userId")}`);
  revalidatePath("/team/accounts");
  revalidatePath(`/team/clients/${clientId}`);
  return result;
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




// ---------------------------------------------------------------- release and notifications (step 6)

/** Pages that show an assessment's status, refreshed after a change. */
function refreshStatusPages(form: FormData) {
  revalidatePath("/team");
  revalidatePath("/team/dashboard", "layout");
  revalidatePath("/team/coaches", "layout");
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

export async function sendWaitingEmails(): Promise<FormResult> {
  const r = await retryPendingEmails();
  revalidatePath("/team/emails");
  if (!r.configured) return { error: "The email service is not set up yet, so nothing was sent." };
  return { done: `Sent ${r.sent}, held ${r.held}, failed ${r.failed}.` };
}

export async function saveEmail(_previous: FormResult, form: FormData): Promise<FormResult> {
  const id = text(form, "id");
  let saved = id;
  const result = await attempt(async () => {
    saved = await saveLibraryEmail(id, {
      name: text(form, "name"),
      subject: text(form, "subject"),
      body: text(form, "body"),
    });
    return "Saved. Every email sent from now on uses this wording.";
  });
  revalidatePath("/team/emails");
  if (!result?.error && id === "new") redirect(`/team/emails/${saved}?done=created`);
  revalidatePath(`/team/emails/${saved}`);
  return result;
}

export async function deleteEmail(_previous: FormResult, form: FormData): Promise<FormResult> {
  const id = text(form, "id");
  const result = await attempt(() => deleteLibraryEmail(id));
  if (result?.error) return result;
  revalidatePath("/team/emails");
  redirect(`/team/emails?done=${/^[a-z_]+$/.test(id) ? "restored" : "deleted"}`);
}

/** Stores a file chosen in the email editor; the editor links the selected words to it. */
export async function attachEmailFile(form: FormData): Promise<{ url?: string; name?: string; error?: string }> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file." };
  try {
    return await uploadEmailFile(file);
  } catch (error) {
    if (error instanceof LibraryError) return { error: error.message };
    console.error(error);
    return { error: "The file could not be attached. Try again." };
  }
}

export async function sendFromLibrary(_previous: FormResult, form: FormData): Promise<FormResult> {
  const result = await attempt(async () => {
    const ids = form.getAll("clientId").filter((v): v is string => typeof v === "string");
    const r = await sendLibraryEmail(text(form, "id"), text(form, "cohortId"), ids);
    const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
    if (!r.configured) return `Recorded for ${people(r.queued)}. Sending is not set up, so nothing left the platform.`;
    const held = r.held
      ? ` ${people(r.held)} with a test address (such as example.com) were recorded but not sent.`
      : "";
    if (r.held === r.queued)
      return `Recorded for ${people(r.held)}, but not sent: test addresses (such as example.com) cannot receive email.`;
    if (r.sent + r.held === r.queued) return `Sent to ${people(r.sent)}.${held}`;
    return `Sent to ${r.sent} of ${people(r.queued)}.${held} The rest will be tried again (see Recorded emails).`;
  });
  revalidatePath("/team/emails");
  return result;
}

// ---------------------------------------------------------------- changes with Undo (Mike, 4 Dec 2026)
// Called from the undo bar's buttons (undoable.tsx), not from forms. Each
// checks access itself, as every action here does; the database checks again.

type Done = { error?: string } | null;

async function tryChange(run: () => Promise<void>, refresh: () => void): Promise<Done> {
  try {
    await run();
  } catch (error) {
    if (error instanceof CampaignError || error instanceof ReleaseError || error instanceof LibraryError || error instanceof AccountError)
      return { error: error.message };
    console.error(error);
    return { error: "That change could not be made. Refresh the page and try again." };
  } finally {
    refresh();
  }
  return null;
}

const statusPages = () => {
  revalidatePath("/team");
  revalidatePath("/team/dashboard", "layout");
  revalidatePath("/team/coaches", "layout");
  revalidatePath("/team/cohorts", "layout");
  revalidatePath("/team/clients", "layout");
  revalidatePath("/team/report", "layout");
};

const emailPages = () => revalidatePath("/team/emails", "layout");

/** Deletes an email an Admin added, once its 30 seconds with Undo are up. */
export async function deleteEmailNow(id: string): Promise<Done> {
  return tryChange(() => deleteLibraryEmail(id), emailPages);
}

/** Puts a built-in email back to its original wording; returns the wording it replaced, for Undo. */
export async function restoreEmailNow(kind: string): Promise<{ error?: string; before?: Template | null }> {
  let before: Template | null = null;
  const done = await tryChange(async () => {
    before = await restoreBuiltInEmail(kind);
  }, emailPages);
  return done ?? { before };
}

/** Undo for restoring: saves the changed wording again. */
export async function putEmailWordingBack(kind: string, wording: Template): Promise<Done> {
  return tryChange(() => putBuiltInEmailBack(kind, wording), emailPages);
}

/** Withdraws a released report, once its 30 seconds with Undo are up. */
/** Releasing a report, after the 30 seconds in which Undo can stop it (Mike, 9 Dec 2026). */
export async function releaseNow(assessmentId: string): Promise<Done> {
  return tryChange(() => releaseReport(assessmentId), statusPages);
}

export async function withdrawNow(releaseId: string): Promise<Done> {
  return tryChange(() => withdrawReport(releaseId), statusPages);
}

export async function removeMemberNow(cohortId: string, clientId: string): Promise<Done> {
  return tryChange(() => removeMember(cohortId, clientId), () => revalidatePath(`/team/cohorts/${cohortId}`));
}

/** Undo for removing a client from a cohort: puts them back. */
export async function putMemberBack(cohortId: string, clientId: string): Promise<Done> {
  return tryChange(() => addMember(cohortId, clientId), () => revalidatePath(`/team/cohorts/${cohortId}`));
}

const accountsPage = () => revalidatePath("/team/accounts");

// Assigning a coach or therapist changes User access, the client's page and the coach's dashboard.
const teamPages = (clientId: string) => () => {
  accountsPage();
  revalidatePath(`/team/clients/${clientId}`);
  revalidatePath("/team/dashboard", "layout");
};

export async function assignCoachClient(coachId: string, clientId: string): Promise<Done> {
  return tryChange(() => assignCoach(coachId, clientId), teamPages(clientId));
}

export async function removeCoachClientNow(coachId: string, clientId: string): Promise<Done> {
  return tryChange(() => unassignCoach(coachId, clientId), teamPages(clientId));
}

/** Undo for removing a client from a coach: assigns them again. */
export async function putCoachClientBack(coachId: string, clientId: string): Promise<Done> {
  return tryChange(() => assignCoach(coachId, clientId), teamPages(clientId));
}

/** From the client's page: adds them to a cohort. */
export async function joinCohort(clientId: string, cohortId: string): Promise<Done> {
  return tryChange(
    () => addMember(cohortId, clientId),
    () => {
      revalidatePath(`/team/clients/${clientId}`);
      revalidatePath(`/team/cohorts/${cohortId}`);
    },
  );
}

/** Removes a login's access; returns a coach's client assignments, so Undo can put them back. */
export async function removeAccessNow(userId: string): Promise<Done & { assignments?: { clientId: string }[] }> {
  let assignments: { clientId: string }[] = [];
  const outcome = await tryChange(
    async () => {
      const view = await listAccounts();
      assignments = view.coachAccess.filter((c) => c.coachId === userId).map((c) => ({ clientId: c.clientId }));
      await removeAccess(userId);
    },
    () => {
      accountsPage();
      revalidatePath(`/team/accounts/${userId}`);
    },
  );
  return outcome ?? { assignments };
}

/** Undo for removing access: gives it back, with a coach's clients. */
export async function giveAccessBack(userId: string, assignments: { clientId: string }[]): Promise<Done> {
  return tryChange(
    async () => {
      await restoreAccess(userId);
      for (const a of assignments) await assignCoach(userId, a.clientId);
    },
    () => {
      accountsPage();
      revalidatePath(`/team/accounts/${userId}`);
    },
  );
}
