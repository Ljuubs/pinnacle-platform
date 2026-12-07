// Logins, access levels, resets and coach access, managed by Admins. Server only.
//
// Every function checks that the signed-in person is an Admin who has
// passed two-factor login. The database checks the same thing again on every
// write (see the access rules migration), so this is belt and braces.

import "server-only";

import { requireAdmin, type Role } from "./session.ts";
import { cannotEmail, newInvitationKey, sendLoginLink, type LoginEmailOutcome } from "./login-emails.ts";
import { loginAdmin, userDatabase } from "./supabase.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const MIN_PASSWORD_LENGTH = 12;
export const SECTION_IDS = ["outer-leadership", "inner-leadership", "attachment", "psychological-health"] as const;

export class AccountError extends Error {
  name = "AccountError";
}

function check<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`Could not ${what}: ${result.error.message}`);
  return (result.data ?? []) as NonNullable<T>;
}

export type LoginState = "invited" | "active" | "removed";

export interface Account {
  userId: string;
  name: string;
  email: string;
  role: Role;
  clientId: string | null;
  /** invited: has not chosen a password yet; removed: an Admin removed their access. */
  state: LoginState;
  twoFactor: boolean;
  invitedAt: string | null;
  lastSignInAt: string | null;
  removedAt: string | null;
}

export interface CoachAccess {
  coachId: string;
  clientId: string;
  sections: string[];
}

export interface LoginEmailRecord {
  kind: "login_invitation" | "password_reset";
  toEmail: string;
  bySelf: boolean;
  createdAt: string;
  status: "requested" | "sent" | "held" | "failed" | "not_sent";
  note: string | null;
}

export interface AccountsView {
  /** Everyone, including removed logins. */
  accounts: Account[];
  clients: { id: string; name: string; hasLogin: boolean; email: string | null }[];
  sections: { id: string; name: string }[];
  coachAccess: CoachAccess[];
}

interface LoginRow {
  user_id: string;
  email: string;
  display_name: string;
  role: Role;
  client_id: string | null;
  state: LoginState;
  two_factor: boolean;
  invited_at: string | null;
  last_sign_in_at: string | null;
  removed_at: string | null;
}

const toAccount = (r: LoginRow): Account => ({
  userId: r.user_id,
  name: r.display_name,
  email: r.email,
  role: r.role,
  clientId: r.client_id,
  state: r.state,
  twoFactor: r.two_factor,
  invitedAt: r.invited_at,
  lastSignInAt: r.last_sign_in_at,
  removedAt: r.removed_at,
});

export async function listAccounts(): Promise<AccountsView> {
  await requireAdmin();
  const db = await userDatabase();
  const [logins, clients, sections, coachClients, coachSections] = await Promise.all([
    db.rpc("team_logins"),
    db.from("clients").select("id, display_name, client_details(email)").order("display_name"),
    db.from("sections").select("id, name, position").order("position"),
    db.from("coach_clients").select("coach_user_id, client_id"),
    db.from("coach_sections").select("coach_user_id, client_id, section_id"),
  ]);
  const rows = check(logins, "list the logins") as LoginRow[];
  // A removed client login no longer holds its client: a new login can be made for that client.
  const withLogin = new Set(
    rows
      .filter((r) => r.state !== "removed")
      .map((r) => r.client_id)
      .filter(Boolean),
  );
  const opened = check(coachSections, "load the opened sections") as {
    coach_user_id: string;
    client_id: string;
    section_id: string;
  }[];
  return {
    accounts: rows.map(toAccount),
    clients: (
      check(clients, "load the clients") as unknown as {
        id: string;
        display_name: string;
        client_details: { email: string | null } | { email: string | null }[] | null;
      }[]
    ).map((c) => ({
      id: c.id,
      name: c.display_name,
      hasLogin: withLogin.has(c.id),
      email: (Array.isArray(c.client_details) ? c.client_details[0] : c.client_details)?.email ?? null,
    })),
    sections: check(sections, "load the sections") as { id: string; name: string }[],
    coachAccess: (
      check(coachClients, "load the coach assignments") as { coach_user_id: string; client_id: string }[]
    ).map((c) => ({
      coachId: c.coach_user_id,
      clientId: c.client_id,
      sections: opened
        .filter((s) => s.coach_user_id === c.coach_user_id && s.client_id === c.client_id)
        .map((s) => s.section_id),
    })),
  };
}

/** One login, with the login emails sent to it (newest first). */
export async function getAccount(
  userId: string,
): Promise<{ account: Account; emails: LoginEmailRecord[]; isSelf: boolean } | null> {
  const session = await requireAdmin();
  if (!UUID.test(userId)) return null;
  const db = await userDatabase();
  const logins = await db.rpc("team_logins");
  const row = (check(logins, "list the logins") as LoginRow[]).find((r) => r.user_id === userId);
  if (!row) return null;
  const emails = await db
    .from("login_emails")
    .select("kind, to_email, requested_by, created_at, status, note")
    .eq("to_user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);
  return {
    account: toAccount(row),
    isSelf: userId === session.userId,
    emails: (
      check(emails, "load the login emails") as {
        kind: LoginEmailRecord["kind"];
        to_email: string;
        requested_by: string | null;
        created_at: string;
        status: LoginEmailRecord["status"];
        note: string | null;
      }[]
    ).map((e) => ({
      kind: e.kind,
      toEmail: e.to_email,
      bySelf: e.requested_by === null,
      createdAt: e.created_at,
      status: e.status,
      note: e.note,
    })),
  };
}

export interface NewAccount {
  name: string;
  email: string;
  role: string;
  /** For a client login: an existing client's id, or "new" to add a new fake client with this name. */
  client: string;
  /** "invite": email them a link to choose their own password; "password": the Admin sets one now (test logins). */
  method: string;
  password: string;
}

/**
 * Creates a login. The access level is prepared first (as an invite), then
 * the login is created; the database joins the two up. With "invite", the
 * login is created without a password and the person is emailed a link to
 * choose one. Fake people only: the database refuses any client not marked
 * as fake.
 */
export async function createAccount(input: NewAccount): Promise<string> {
  const session = await requireAdmin();
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  const byInvitation = input.method !== "password";
  if (!name) throw new AccountError("Please give a name.");
  if (!EMAIL.test(email)) throw new AccountError("Please give a valid email address.");
  if (!["admin", "coach", "client"].includes(input.role)) throw new AccountError("Please choose an access level.");
  if (byInvitation) {
    const blocked = cannotEmail();
    if (blocked)
      throw new AccountError(
        `An invitation cannot be emailed to this address. ${blocked} Choose “Set a password now” instead.`,
      );
  } else if (input.password.length < MIN_PASSWORD_LENGTH) {
    throw new AccountError(`The password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const db = await userDatabase();
  let clientId: string | null = null;
  // An existing client's login carries the client's own name.
  let loginName = name;
  let existing: { email: string | null; phone: string | null } | null = null;
  if (input.role === "client") {
    if (input.client === "new") {
      const created = await db.from("clients").insert({ display_name: name }).select("id").single();
      if (created.error) throw new Error(`Could not add the client: ${created.error.message}`);
      clientId = created.data.id as string;
    } else if (UUID.test(input.client)) {
      clientId = input.client;
      const client = await db
        .from("clients")
        .select("display_name, client_details(email, phone)")
        .eq("id", clientId)
        .maybeSingle();
      if (client.error) throw new Error(`Could not load the client: ${client.error.message}`);
      if (!client.data) throw new AccountError("Please choose which client this login is for.");
      const row = client.data as unknown as {
        display_name: string;
        client_details: { email: string | null; phone: string | null } | { email: string | null; phone: string | null }[] | null;
      };
      loginName = row.display_name;
      existing = (Array.isArray(row.client_details) ? row.client_details[0] : row.client_details) ?? null;
    } else {
      throw new AccountError("Please choose which client this login is for.");
    }
  }

  const invite = await db
    .from("account_invites")
    .insert({ email, role: input.role, display_name: loginName, client_id: clientId, created_by: session.userId });
  if (invite.error) {
    if (invite.error.code === "23505")
      throw new AccountError("That email address or client already has a login being set up.");
    throw new Error(`Could not prepare the login: ${invite.error.message}`);
  }

  const created = await loginAdmin().createUser(
    byInvitation ? { email, email_confirm: false } : { email, password: input.password, email_confirm: true },
  );
  if (created.error) {
    await db.from("account_invites").delete().eq("email", email);
    if (/already been registered|already exists/i.test(created.error.message)) {
      throw new AccountError(
        "That email address already has a login. If its access was removed, give it back from its page below.",
      );
    }
    throw new AccountError(`Supabase did not create the login: ${created.error.message}`);
  }
  // A client with no email in their details gets the login's address there,
  // so the client record and the login agree (recorded like any change).
  if (clientId && !existing?.email) {
    const saved = await db.rpc("update_client_details", {
      p_client_id: clientId,
      p_name: loginName,
      p_email: email,
      p_phone: existing?.phone ?? "",
    });
    if (saved.error) throw new Error(`Could not save the client's email: ${saved.error.message}`);
  }
  if (!byInvitation) return "Login created. Share the email address and password with them privately.";

  const sent = await emailLink(created.data.user.id, "login_invitation");
  return sent.status === "sent"
    ? `Login created and an invitation emailed to ${email}. The link works until they have chosen their password; you can send it again from their page.`
    : `Login created, but the invitation was not sent (${sent.note}). You can send it again from their page.`;
}

/**
 * Emails a login link to someone else's login, and records it. An
 * invitation goes to someone who has not chosen a password yet; anyone else
 * gets a password-reset link.
 */
async function emailLink(userId: string, kind: "login_invitation" | "password_reset"): Promise<LoginEmailOutcome> {
  const db = await userDatabase();
  const logins = await db.rpc("team_logins");
  const row = (check(logins, "list the logins") as LoginRow[]).find((r) => r.user_id === userId);
  if (!row) throw new AccountError("No such login.");
  const recorded = await db.rpc("request_login_email", { p_kind: kind, p_email: row.email });
  if (recorded.error) throw new AccountError(recorded.error.message);
  const record = (recorded.data as { id: string }[])[0];
  const to = { email: row.email, toName: row.display_name, recordId: record.id };
  let outcome: LoginEmailOutcome;
  if (kind === "login_invitation") {
    // A new key replaces any earlier invitation, so only the newest link works.
    const { key, hash } = newInvitationKey();
    const saved = await db.rpc("set_invitation_key", { p_user_id: userId, p_key_hash: hash });
    outcome = saved.error
      ? { status: "failed", note: saved.error.message }
      : await sendLoginLink({ ...to, kind, invitationKey: key });
  } else {
    outcome = await sendLoginLink({ ...to, kind });
  }
  const finished = await db.rpc("finish_login_email", {
    p_id: record.id,
    p_status: outcome.status,
    p_note: outcome.note,
  });
  if (finished.error)
    console.error(`Could not record the result of login email ${record.id}: ${finished.error.message}`);
  return outcome;
}

/** Sends the invitation again (not chosen a password yet) or a password-reset link (everyone else). */
export async function sendLoginLinkTo(userId: string): Promise<string> {
  await requireAdmin();
  if (!UUID.test(userId)) throw new AccountError("No such login.");
  const db = await userDatabase();
  const row = (check(await db.rpc("team_logins"), "list the logins") as LoginRow[]).find((r) => r.user_id === userId);
  if (!row) throw new AccountError("No such login.");
  const kind = row.state === "invited" ? "login_invitation" : "password_reset";
  const outcome = await emailLink(userId, kind);
  const what = kind === "login_invitation" ? "The invitation" : "A password-reset link";
  if (outcome.status === "sent") return `${what} has been emailed to ${row.email}.`;
  throw new AccountError(`${what} was not sent: ${outcome.note ?? outcome.status}`);
}

async function runAdminFunction(name: string, args: Record<string, unknown>): Promise<void> {
  await requireAdmin();
  const db = await userDatabase();
  const result = await db.rpc(name, args);
  // The database's own refusals are written for people; pass them on.
  if (result.error) throw new AccountError(result.error.message);
}

export async function setAccessLevel(userId: string, role: string): Promise<void> {
  if (!UUID.test(userId)) throw new AccountError("No such login.");
  await runAdminFunction("set_access_level", { p_user_id: userId, p_role: role });
}

export async function removeAccess(userId: string): Promise<void> {
  if (!UUID.test(userId)) throw new AccountError("No such login.");
  await runAdminFunction("remove_access", { p_user_id: userId });
}

/** Deletes a login for good, once its access has been removed (Mike, 3 Dec 2026). The client profile, answers and reports stay. */
export async function deleteRemovedLogin(userId: string): Promise<void> {
  if (!UUID.test(userId)) throw new AccountError("No such login.");
  await runAdminFunction("delete_removed_login", { p_user_id: userId });
}

export async function restoreAccess(userId: string): Promise<void> {
  if (!UUID.test(userId)) throw new AccountError("No such login.");
  await runAdminFunction("restore_access", { p_user_id: userId });
}

export async function resetTwoFactor(userId: string): Promise<void> {
  if (!UUID.test(userId)) throw new AccountError("No such login.");
  await runAdminFunction("reset_two_factor", { p_user_id: userId });
}

function ids(coachId: string, clientId: string) {
  if (!UUID.test(coachId) || !UUID.test(clientId)) throw new AccountError("Unknown coach or client.");
}

export async function assignCoach(coachId: string, clientId: string): Promise<void> {
  const session = await requireAdmin();
  ids(coachId, clientId);
  const db = await userDatabase();
  const result = await db
    .from("coach_clients")
    .insert({ coach_user_id: coachId, client_id: clientId, assigned_by: session.userId });
  if (result.error && result.error.code !== "23505")
    throw new Error(`Could not assign the client: ${result.error.message}`);
}

/** Takes the client away from the coach; the sections opened to them for that client close too. */
export async function unassignCoach(coachId: string, clientId: string): Promise<void> {
  await requireAdmin();
  ids(coachId, clientId);
  const db = await userDatabase();
  const result = await db.from("coach_clients").delete().eq("coach_user_id", coachId).eq("client_id", clientId);
  if (result.error) throw new Error(`Could not remove the client: ${result.error.message}`);
}

/** Sets exactly which report sections are open to a coach for one client. */
export async function setOpenSections(coachId: string, clientId: string, sections: string[]): Promise<void> {
  const session = await requireAdmin();
  ids(coachId, clientId);
  const wanted = SECTION_IDS.filter((s) => sections.includes(s));
  const db = await userDatabase();
  const closing = await db
    .from("coach_sections")
    .delete()
    .eq("coach_user_id", coachId)
    .eq("client_id", clientId)
    .not("section_id", "in", `(${wanted.length ? wanted.join(",") : "none"})`);
  if (closing.error) throw new Error(`Could not close sections: ${closing.error.message}`);
  if (wanted.length) {
    const opening = await db.from("coach_sections").upsert(
      wanted.map((section_id) => ({
        coach_user_id: coachId,
        client_id: clientId,
        section_id,
        opened_by: session.userId,
      })),
      { onConflict: "coach_user_id,client_id,section_id", ignoreDuplicates: true },
    );
    if (opening.error) throw new Error(`Could not open sections: ${opening.error.message}`);
  }
}
