// Logins and coach access, managed by Admins. Server only.
//
// Every function checks that the signed-in person is an Admin who has
// passed two-factor login. The database checks the same thing again on every
// write (see the access rules migration), so this is belt and braces.

import "server-only";

import { requireAdmin, type Role } from "./session.ts";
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

export interface Account {
  userId: string;
  name: string;
  email: string;
  role: Role;
  clientId: string | null;
}

export interface CoachAccess {
  coachId: string;
  clientId: string;
  sections: string[];
}

export interface AccountsView {
  accounts: Account[];
  clients: { id: string; name: string; hasLogin: boolean }[];
  sections: { id: string; name: string }[];
  coachAccess: CoachAccess[];
}

export async function listAccounts(): Promise<AccountsView> {
  await requireAdmin();
  const db = await userDatabase();
  const [users, clients, sections, coachClients, coachSections, logins] = await Promise.all([
    db.from("app_users").select("user_id, role, display_name, client_id").order("display_name"),
    db.from("clients").select("id, display_name").order("display_name"),
    db.from("sections").select("id, name, position").order("position"),
    db.from("coach_clients").select("coach_user_id, client_id"),
    db.from("coach_sections").select("coach_user_id, client_id, section_id"),
    loginAdmin().listUsers({ perPage: 1000 }),
  ]);
  if (logins.error) throw new Error(`Could not list the logins: ${logins.error.message}`);
  const emailOf = new Map(logins.data.users.map((u) => [u.id, u.email ?? ""]));
  const userRows = check(users, "load the access levels") as { user_id: string; role: Role; display_name: string; client_id: string | null }[];
  const withLogin = new Set(userRows.map((u) => u.client_id).filter(Boolean));
  const opened = check(coachSections, "load the opened sections") as { coach_user_id: string; client_id: string; section_id: string }[];
  return {
    accounts: userRows.map((u) => ({
      userId: u.user_id,
      name: u.display_name,
      email: emailOf.get(u.user_id) ?? "",
      role: u.role,
      clientId: u.client_id,
    })),
    clients: (check(clients, "load the clients") as { id: string; display_name: string }[]).map((c) => ({
      id: c.id,
      name: c.display_name,
      hasLogin: withLogin.has(c.id),
    })),
    sections: check(sections, "load the sections") as { id: string; name: string }[],
    coachAccess: (check(coachClients, "load the coach assignments") as { coach_user_id: string; client_id: string }[]).map((c) => ({
      coachId: c.coach_user_id,
      clientId: c.client_id,
      sections: opened.filter((s) => s.coach_user_id === c.coach_user_id && s.client_id === c.client_id).map((s) => s.section_id),
    })),
  };
}

export interface NewAccount {
  name: string;
  email: string;
  role: string;
  /** For a client login: an existing client's id, or "new" to add a new fake client with this name. */
  client: string;
  password: string;
}

/**
 * Creates a login. The access level is prepared first (as an invite), then
 * the login is created; the database joins the two up. Fake people only:
 * the database refuses any client not marked as fake.
 */
export async function createAccount(input: NewAccount): Promise<void> {
  const session = await requireAdmin();
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) throw new AccountError("Please give a name.");
  if (!EMAIL.test(email)) throw new AccountError("Please give a valid email address.");
  if (!["admin", "coach", "client"].includes(input.role)) throw new AccountError("Please choose an access level.");
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    throw new AccountError(`The password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const db = await userDatabase();
  let clientId: string | null = null;
  if (input.role === "client") {
    if (input.client === "new") {
      const created = await db.from("clients").insert({ display_name: name }).select("id").single();
      if (created.error) throw new Error(`Could not add the client: ${created.error.message}`);
      clientId = created.data.id as string;
    } else if (UUID.test(input.client)) {
      clientId = input.client;
    } else {
      throw new AccountError("Please choose which client this login is for.");
    }
  }

  const invite = await db
    .from("account_invites")
    .insert({ email, role: input.role, display_name: name, client_id: clientId, created_by: session.userId });
  if (invite.error) {
    if (invite.error.code === "23505") throw new AccountError("That email address or client already has a login being set up.");
    throw new Error(`Could not prepare the login: ${invite.error.message}`);
  }

  const created = await loginAdmin().createUser({ email, password: input.password, email_confirm: true });
  if (created.error) {
    await db.from("account_invites").delete().eq("email", email);
    throw new AccountError(`Supabase did not create the login: ${created.error.message}`);
  }
}

function ids(coachId: string, clientId: string) {
  if (!UUID.test(coachId) || !UUID.test(clientId)) throw new AccountError("Unknown coach or client.");
}

export async function assignCoach(coachId: string, clientId: string): Promise<void> {
  const session = await requireAdmin();
  ids(coachId, clientId);
  const db = await userDatabase();
  const result = await db.from("coach_clients").insert({ coach_user_id: coachId, client_id: clientId, assigned_by: session.userId });
  if (result.error && result.error.code !== "23505") throw new Error(`Could not assign the client: ${result.error.message}`);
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
      wanted.map((section_id) => ({ coach_user_id: coachId, client_id: clientId, section_id, opened_by: session.userId })),
      { onConflict: "coach_user_id,client_id,section_id", ignoreDuplicates: true },
    );
    if (opening.error) throw new Error(`Could not open sections: ${opening.error.message}`);
  }
}
