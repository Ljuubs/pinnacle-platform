// Cohorts, campaigns and the client hub. Server only.
//
// As everywhere, each function first checks who is signed in, then reads and
// writes as that person, so the database's access rules decide what comes
// back: a coach gets only their own clients' rows, and only an Admin can
// change anything here.

import "server-only";

import { parseDate, stageOf, tally, type Progress, type Stage, type Tally } from "../campaigns/status.ts";
import { deliverPendingEmails } from "./email.ts";
import { requireAdmin, requireTeam, type Role } from "./session.ts";
import { loginAdmin, userDatabase } from "./supabase.ts";

import type { SupabaseClient } from "@supabase/supabase-js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type Kind = "pre" | "post";

/** A problem with what was typed, shown back on the form. */
export class CampaignError extends Error {
  name = "CampaignError";
}

export class NotFoundError extends Error {
  name = "NotFoundError";
}

function check<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`Could not ${what}: ${result.error.message}`);
  return (result.data ?? []) as NonNullable<T>;
}

function id(value: string, what: string): string {
  if (!UUID.test(value)) throw new NotFoundError(`No such ${what}.`);
  return value;
}

function date(value: string): string | null {
  try {
    return parseDate(value);
  } catch (error) {
    if (error instanceof RangeError) throw new CampaignError(error.message);
    throw error;
  }
}

interface ProgressRow {
  assignment_id: string;
  answered: number;
  total: number;
  last_saved_at: string | null;
}

interface Extras {
  releasedAt: string | null;
  lastInvitedAt: string | null;
  lastRemindedAt: string | null;
}

/**
 * How far each visible assessment has got, by assessment id, with when its
 * report was released and when the client was last emailed (build step 6).
 */
export async function progressById(db: SupabaseClient): Promise<Map<string, ProgressRow & Extras>> {
  const [progress, releases, emails] = await Promise.all([
    db.rpc("assessment_progress"),
    db.from("report_releases").select("assignment_id, released_at").is("withdrawn_at", null),
    db.rpc("last_reminders"),
  ]);
  const released = new Map(
    (check(releases, "load the released reports") as { assignment_id: string; released_at: string }[]).map((r) => [
      r.assignment_id,
      r.released_at,
    ]),
  );
  const emailed = new Map(
    (
      check(emails, "load the reminder dates") as {
        assignment_id: string;
        last_invited_at: string | null;
        last_reminded_at: string | null;
      }[]
    ).map((r) => [r.assignment_id, r]),
  );
  const rows = check(progress, "load progress") as ProgressRow[];
  return new Map(
    rows.map((r) => [
      r.assignment_id,
      {
        ...r,
        releasedAt: released.get(r.assignment_id) ?? null,
        lastInvitedAt: emailed.get(r.assignment_id)?.last_invited_at ?? null,
        lastRemindedAt: emailed.get(r.assignment_id)?.last_reminded_at ?? null,
      },
    ]),
  );
}

export interface AssignmentRow {
  id: string;
  kind: Kind;
  subject_client_id: string;
  campaign_id: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface AssessmentStatus extends Stage {
  id: string;
  kind: Kind;
  clientId: string;
  campaignId: string | null;
  sentAt: string;
  answered: number;
  total: number;
  lastSavedAt: string | null;
  submitted: boolean;
  /** When it was submitted (null if not yet). */
  submittedAt: string | null;
  /** When the report was released to the client (null if not, or withdrawn). */
  releasedAt: string | null;
  /** When the client was last emailed an invitation or a reminder (team only; null if never). */
  lastInvitedAt: string | null;
  lastRemindedAt: string | null;
}

export function status(a: AssignmentRow, p: (ProgressRow & Extras) | undefined, dueOn: string | null): AssessmentStatus {
  const progress: Progress = {
    completedAt: a.completed_at,
    answered: p?.answered ?? 0,
    total: p?.total ?? 0,
    lastSavedAt: p?.last_saved_at ?? null,
  };
  return {
    ...stageOf(progress, dueOn),
    id: a.id,
    kind: a.kind,
    clientId: a.subject_client_id,
    campaignId: a.campaign_id,
    sentAt: a.created_at,
    answered: progress.answered,
    total: progress.total,
    lastSavedAt: progress.lastSavedAt,
    submitted: a.completed_at !== null,
    submittedAt: a.completed_at,
    releasedAt: p?.releasedAt ?? null,
    lastInvitedAt: p?.lastInvitedAt ?? null,
    lastRemindedAt: p?.lastRemindedAt ?? null,
  };
}

// ---------------------------------------------------------------- cohorts

export interface CohortSummary {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string | null;
  members: number;
  /** The members' names this viewer may see, alphabetical (for the initials on the cohort's card). */
  memberNames: string[];
  campaigns: CohortCampaignSummary[];
}

export interface CohortCampaignSummary {
  id: string;
  kind: Kind;
  dueOn: string | null;
  tally: Tally;
  /** Reports released to the client (and not withdrawn). */
  released: number;
  /** Submitted, report not yet released. */
  toRelease: number;
  /** Sent, not submitted, past the due date. */
  overdue: number;
}

interface CohortRow {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string | null;
  cohort_members: { client_id: string; clients: { display_name: string } | null }[];
  campaigns: { id: string; kind: Kind; due_on: string | null }[];
}

/** Cohorts this team member may see, newest first, each with a summary of its campaigns. */
export async function listCohorts(): Promise<CohortSummary[]> {
  await requireTeam();
  const db = await userDatabase();
  const [cohorts, assignments, progress] = await Promise.all([
    db
      .from("cohorts")
      .select("id, name, starts_on, ends_on, cohort_members(client_id, clients(display_name)), campaigns(id, kind, due_on)")
      .order("starts_on", { ascending: false }),
    db
      .from("assignments")
      .select("id, kind, subject_client_id, campaign_id, created_at, completed_at")
      .not("campaign_id", "is", null),
    progressById(db),
  ]);
  const rows = check(assignments, "load the assessments") as AssignmentRow[];
  return (check(cohorts, "load the cohorts") as unknown as CohortRow[]).map((c) => ({
    id: c.id,
    name: c.name,
    startsOn: c.starts_on,
    endsOn: c.ends_on,
    members: c.cohort_members.length,
    memberNames: c.cohort_members
      .flatMap((m) => (m.clients ? [m.clients.display_name] : []))
      .sort((x, y) => x.localeCompare(y)),
    campaigns: [...c.campaigns]
      .sort((x, y) => (x.kind === y.kind ? 0 : x.kind === "pre" ? -1 : 1))
      .map((k) => {
        const list = rows.filter((a) => a.campaign_id === k.id).map((a) => status(a, progress.get(a.id), k.due_on));
        return {
          id: k.id,
          kind: k.kind,
          dueOn: k.due_on,
          tally: tally(list),
          released: list.filter((a) => a.releasedAt).length,
          toRelease: list.filter((a) => a.submitted && !a.releasedAt).length,
          overdue: list.filter((a) => a.overdue).length,
        };
      }),
  }));
}

export async function createCohort(input: { name: string; startsOn: string; endsOn: string }): Promise<string> {
  const session = await requireAdmin();
  const name = input.name.trim();
  if (!name) throw new CampaignError("Please give the cohort a name.");
  const startsOn = date(input.startsOn);
  if (!startsOn) throw new CampaignError("Please give the start date.");
  const endsOn = date(input.endsOn);
  if (endsOn && endsOn < startsOn) throw new CampaignError("The end date must not be before the start date.");
  const db = await userDatabase();
  const created = await db
    .from("cohorts")
    .insert({ name, starts_on: startsOn, ends_on: endsOn, created_by: session.userId })
    .select("id")
    .single();
  if (created.error) {
    if (created.error.code === "23505") throw new CampaignError("A cohort with that name already exists.");
    throw new Error(`Could not add the cohort: ${created.error.message}`);
  }
  return created.data.id as string;
}

export interface CampaignView {
  id: string;
  kind: Kind;
  dueOn: string | null;
  questionSet: string;
  startedAt: string;
  tally: Tally;
  /** One row per member who has received it (that this viewer may see). */
  assessments: AssessmentStatus[];
  /** Members who have not received it yet. */
  waiting: number;
}

export interface CohortView {
  id: string;
  name: string;
  startsOn: string;
  endsOn: string | null;
  /** hasLogin: whether the client can be sent anything (Admins only; always true for a coach's view). */
  members: { id: string; name: string; hasLogin: boolean }[];
  campaigns: CampaignView[];
  /** Admins only: clients who could be added. */
  otherClients: { id: string; name: string }[];
  /** Admins only, for a new pre-program campaign: the live question sets to choose from, newest first. */
  questionSets: { id: string; label: string }[];
}

export async function getCohort(cohortId: string): Promise<CohortView> {
  const session = await requireTeam();
  const isAdmin = session.role === "admin";
  const db = await userDatabase();
  id(cohortId, "cohort");
  const cohort = await db
    .from("cohorts")
    .select(
      "id, name, starts_on, ends_on, cohort_members(client_id, clients(display_name)), campaigns(id, kind, due_on, created_at, question_sets(name, version))",
    )
    .eq("id", cohortId)
    .maybeSingle();
  if (cohort.error) throw new Error(`Could not load the cohort: ${cohort.error.message}`);
  if (!cohort.data) throw new NotFoundError("No such cohort.");
  const c = cohort.data as unknown as {
    id: string;
    name: string;
    starts_on: string;
    ends_on: string | null;
    cohort_members: { client_id: string; clients: { display_name: string } }[];
    campaigns: {
      id: string;
      kind: Kind;
      due_on: string | null;
      created_at: string;
      question_sets: { name: string; version: number };
    }[];
  };
  const campaignIds = c.campaigns.map((k) => k.id);
  const [assignments, progress, clients, sets, logins] = await Promise.all([
    campaignIds.length
      ? db
          .from("assignments")
          .select("id, kind, subject_client_id, campaign_id, created_at, completed_at")
          .in("campaign_id", campaignIds)
      : Promise.resolve({ data: [], error: null }),
    progressById(db),
    isAdmin
      ? db.from("clients").select("id, display_name").order("display_name")
      : Promise.resolve({ data: [], error: null }),
    isAdmin
      ? db
          .from("question_sets")
          .select("id, name, version")
          .not("locked_at", "is", null)
          .order("version", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    isAdmin ? db.rpc("team_logins") : Promise.resolve({ data: null, error: null }),
  ]);
  const rows = check(assignments, "load the assessments") as AssignmentRow[];
  // A removed login no longer counts: nothing can be sent to it.
  const withLogin = isAdmin
    ? new Set(
        ((check(logins, "list the logins") ?? []) as { client_id: string | null; state: string }[])
          .filter((r) => r.state !== "removed" && r.client_id)
          .map((r) => r.client_id),
      )
    : null;
  const members = c.cohort_members
    .map((m) => ({ id: m.client_id, name: m.clients.display_name, hasLogin: withLogin ? withLogin.has(m.client_id) : true }))
    .sort((x, y) => x.name.localeCompare(y.name));
  const memberIds = new Set(members.map((m) => m.id));
  const nameOf = new Map(members.map((m) => [m.id, m.name]));
  return {
    id: c.id,
    name: c.name,
    startsOn: c.starts_on,
    endsOn: c.ends_on,
    members,
    campaigns: [...c.campaigns]
      .sort((x, y) => (x.kind === y.kind ? 0 : x.kind === "pre" ? -1 : 1))
      .map((k) => {
        const assessments = rows
          .filter((a) => a.campaign_id === k.id)
          .map((a) => status(a, progress.get(a.id), k.due_on))
          .sort((x, y) => (nameOf.get(x.clientId) ?? "").localeCompare(nameOf.get(y.clientId) ?? ""));
        const received = new Set(assessments.map((a) => a.clientId));
        return {
          id: k.id,
          kind: k.kind,
          dueOn: k.due_on,
          questionSet: `${k.question_sets.name}, version ${k.question_sets.version}`,
          startedAt: k.created_at,
          tally: tally(assessments),
          assessments,
          waiting: members.filter((m) => !received.has(m.id)).length,
        };
      }),
    otherClients: (check(clients, "load the clients") as { id: string; display_name: string }[])
      .filter((x) => !memberIds.has(x.id))
      .map((x) => ({ id: x.id, name: x.display_name })),
    questionSets: (
      check(sets, "load the question sets") as { id: string; name: string; version: number }[]
    ).map((s) => ({
      id: s.id,
      label: `${s.name}, version ${s.version}`,
    })),
  };
}

export async function addMember(cohortId: string, clientId: string): Promise<void> {
  const session = await requireAdmin();
  const db = await userDatabase();
  const result = await db
    .from("cohort_members")
    .insert({ cohort_id: id(cohortId, "cohort"), client_id: id(clientId, "client"), added_by: session.userId });
  if (result.error && result.error.code !== "23505")
    throw new Error(`Could not add the client: ${result.error.message}`);
}

/** Takes a client out of a cohort. Assessments already sent stay with the campaign. */
export async function removeMember(cohortId: string, clientId: string): Promise<void> {
  await requireAdmin();
  const db = await userDatabase();
  const result = await db
    .from("cohort_members")
    .delete()
    .eq("cohort_id", id(cohortId, "cohort"))
    .eq("client_id", id(clientId, "client"));
  if (result.error) throw new Error(`Could not remove the client: ${result.error.message}`);
}

// ---------------------------------------------------------------- campaigns

/**
 * Sets up a cohort's pre- or post-program campaign. It sends nothing: the
 * Admin then chooses the clients to send it to (sendCampaignTo). A
 * post-program campaign always uses the pre-program campaign's question set,
 * and only a live question set can be used; the database checks both.
 */
export async function startCampaign(input: {
  cohortId: string;
  kind: string;
  questionSetId: string;
  dueOn: string;
}): Promise<void> {
  const session = await requireAdmin();
  const cohortId = id(input.cohortId, "cohort");
  if (input.kind !== "pre" && input.kind !== "post") throw new CampaignError("Please choose pre- or post-program.");
  const dueOn = date(input.dueOn);
  const db = await userDatabase();
  const existing = check(
    await db.from("campaigns").select("kind, question_set_id").eq("cohort_id", cohortId),
    "load the campaigns",
  ) as {
    kind: Kind;
    question_set_id: string;
  }[];
  if (existing.some((k) => k.kind === input.kind)) throw new CampaignError("This cohort already has that campaign.");
  const pre = existing.find((k) => k.kind === "pre");
  let questionSetId: string;
  if (input.kind === "post") {
    if (!pre)
      throw new CampaignError("Start the pre-program campaign first; the post-program one uses the same questions.");
    questionSetId = pre.question_set_id;
  } else {
    if (!UUID.test(input.questionSetId)) throw new CampaignError("Please choose a question set.");
    questionSetId = input.questionSetId;
  }
  const created = await db
    .from("campaigns")
    .insert({
      cohort_id: cohortId,
      kind: input.kind,
      question_set_id: questionSetId,
      due_on: dueOn,
      created_by: session.userId,
    })
    .select("id")
    .single();
  if (created.error) {
    // A draft question set is refused by the database.
    if (created.error.message.includes("still a draft")) throw new CampaignError(created.error.message);
    throw new Error(`Could not set up the campaign: ${created.error.message}`);
  }
}

export interface SendResult {
  sent: number;
  reminded: number;
  skipped: number;
}

/**
 * Sends a campaign to the chosen clients of its cohort: those who have not had
 * it are sent it; those who have it but have not submitted get the reminder
 * email; those who have submitted are left alone.
 */
export async function sendCampaignTo(campaignId: string, clientIds: string[]): Promise<SendResult> {
  await requireAdmin();
  if (clientIds.length === 0) throw new CampaignError("Please tick at least one client.");
  const db = await userDatabase();
  const result = await db.rpc("send_campaign_to", {
    p_campaign_id: id(campaignId, "campaign"),
    p_client_ids: clientIds.map((c) => id(c, "client")),
  });
  if (result.error) throw new Error(`Could not send the assessment: ${result.error.message}`);
  // Each client sent it or reminded, with a login, now has an email waiting.
  await deliverPendingEmails();
  const row = (Array.isArray(result.data) ? result.data[0] : result.data) as SendResult | undefined;
  return { sent: row?.sent ?? 0, reminded: row?.reminded ?? 0, skipped: row?.skipped ?? 0 };
}

/** Sends a campaign to members who have not had it yet (for example, added later). Returns how many were sent. */
export async function sendCampaign(campaignId: string): Promise<number> {
  await requireAdmin();
  const db = await userDatabase();
  const sent = await db.rpc("send_campaign", { p_campaign_id: id(campaignId, "campaign") });
  if (sent.error) throw new Error(`Could not send the campaign: ${sent.error.message}`);
  // Each client with a login now has an invitation waiting.
  await deliverPendingEmails();
  return sent.data as number;
}

export async function setDueDate(campaignId: string, dueOn: string): Promise<void> {
  await requireAdmin();
  const db = await userDatabase();
  const result = await db
    .from("campaigns")
    .update({ due_on: date(dueOn) })
    .eq("id", id(campaignId, "campaign"));
  if (result.error) throw new Error(`Could not change the due date: ${result.error.message}`);
}

// ---------------------------------------------------------------- clients

export interface ClientListItem {
  id: string;
  name: string;
  cohorts: string[];
  /** The most recent pre-program and post-program assessment, if any; each carries its report's release. */
  pre: AssessmentStatus | null;
  post: AssessmentStatus | null;
}

/** Clients this team member may see (all for an Admin, assigned ones for a coach), with where each stands. */
export async function listClients(): Promise<ClientListItem[]> {
  await requireTeam();
  const db = await userDatabase();
  const [clients, assignments, progress, campaigns] = await Promise.all([
    db.from("clients").select("id, display_name, cohort_members(cohorts(name))").order("display_name"),
    db
      .from("assignments")
      .select("id, kind, subject_client_id, campaign_id, created_at, completed_at")
      .order("created_at", { ascending: false }),
    progressById(db),
    db.from("campaigns").select("id, due_on"),
  ]);
  const dueOf = new Map(
    (check(campaigns, "load the campaigns") as { id: string; due_on: string | null }[]).map((k) => [k.id, k.due_on]),
  );
  const rows = check(assignments, "load the assessments") as AssignmentRow[];
  const latest = (clientId: string, kind: Kind) => {
    const a = rows.find((r) => r.subject_client_id === clientId && r.kind === kind);
    return a ? status(a, progress.get(a.id), a.campaign_id ? (dueOf.get(a.campaign_id) ?? null) : null) : null;
  };
  return (
    check(clients, "load the clients") as unknown as {
      id: string;
      display_name: string;
      cohort_members: { cohorts: { name: string } }[];
    }[]
  ).map((c) => ({
    id: c.id,
    name: c.display_name,
    cohorts: c.cohort_members.map((m) => m.cohorts.name).sort(),
    pre: latest(c.id, "pre"),
    post: latest(c.id, "post"),
  }));
}

/** Admins only: adds an invented client (no login; create one on the logins page). */
export async function addClient(name: string): Promise<string> {
  await requireAdmin();
  const display = name.trim();
  if (!display) throw new CampaignError("Please give the client's name.");
  const db = await userDatabase();
  const created = await db.from("clients").insert({ display_name: display }).select("id").single();
  if (created.error) throw new Error(`Could not add the client: ${created.error.message}`);
  return created.data.id as string;
}

/**
 * Admins only: changes a client's name, email and phone. The database checks
 * the values and records every change with the value it replaced.
 */
export async function updateClientDetails(
  clientId: string,
  values: { name: string; email: string; phone: string },
): Promise<void> {
  const session = await requireTeam();
  if (session.role !== "admin") throw new CampaignError("Only an Admin can change a client's details.");
  id(clientId, "client");
  if (!values.name.trim()) throw new CampaignError("Please give the client's name.");
  const db = await userDatabase();
  // One address per client (audit, 9 Dec 2026): when the client has a login,
  // its own address changes too, so emails and signing in use the address
  // shown on the client page. The login changes first; if saving the details
  // then fails, the login is put back.
  const email = values.email.trim().toLowerCase();
  const login = check(await db.rpc("client_login", { p_client_id: clientId }), "find the client's login") as {
    user_id: string;
    email: string;
  }[];
  const moveLogin = login[0] && email && login[0].email !== email ? login[0] : null;
  if (moveLogin) {
    const taken = await db.rpc("email_has_other_login", { p_email: email, p_user_id: moveLogin.user_id });
    if (taken.error) throw new Error(`Could not check the email address: ${taken.error.message}`);
    if (taken.data === true) throw new CampaignError("Another login already uses that email address.");
    const moved = await loginAdmin().updateUserById(moveLogin.user_id, { email, email_confirm: true });
    if (moved.error) throw new CampaignError(`The login's email could not be changed: ${moved.error.message}`);
  }
  const { error } = await db.rpc("update_client_details", {
    p_client_id: clientId,
    p_name: values.name,
    p_email: values.email,
    p_phone: values.phone,
  });
  if (error) {
    if (moveLogin) await loginAdmin().updateUserById(moveLogin.user_id, { email: moveLogin.email, email_confirm: true });
    if (error.code === "P0001") throw new CampaignError(error.message);
    throw new Error(`Could not save the client's details: ${error.message}`);
  }
}

/**
 * Admins only: changes one of a client's details (name, email or phone),
 * keeping the other two as they are. Used by editing in place on the client
 * page; the change is recorded like any other (update_client_details).
 */
/**
 * Admins: one detail at a time. Name and phone change in place on the client
 * page; the email only from the client's login in User access (Mike, 9 Dec
 * 2026), where it changes the login's address too.
 */
export async function updateClientField(clientId: string, field: "name" | "email" | "phone", value: string): Promise<void> {
  id(clientId, "client");
  const db = await userDatabase();
  const [client, details] = await Promise.all([
    db.from("clients").select("display_name").eq("id", clientId).maybeSingle(),
    db.from("client_details").select("email, phone").eq("client_id", clientId).maybeSingle(),
  ]);
  if (client.error) throw new Error(`Could not load the client: ${client.error.message}`);
  if (!client.data) throw new CampaignError("There is no such client.");
  if (details.error) throw new Error(`Could not load the client's details: ${details.error.message}`);
  const now = {
    name: (client.data as { display_name: string }).display_name,
    email: (details.data as { email: string | null } | null)?.email ?? "",
    phone: (details.data as { phone: string | null } | null)?.phone ?? "",
  };
  await updateClientDetails(clientId, { ...now, [field]: value });
}

/**
 * Admins only: deletes a client profile made by mistake, with its login.
 * The database refuses once any answer has been saved or a report released.
 */
export async function deleteEmptyClient(clientId: string): Promise<void> {
  const session = await requireTeam();
  if (session.role !== "admin") throw new CampaignError("Only an Admin can delete a client.");
  id(clientId, "client");
  const db = await userDatabase();
  const { error } = await db.rpc("delete_empty_client", { p_client_id: clientId });
  if (error) {
    if (error.code === "P0001") throw new CampaignError(error.message);
    throw new Error(`Could not delete the client: ${error.message}`);
  }
}

export interface ClientHub {
  id: string;
  name: string;
  isFake: boolean;
  addedAt: string;
  cohorts: { id: string; name: string; startsOn: string; endsOn: string | null }[];
  assessments: (AssessmentStatus & { campaignLabel: string | null; cohortId: string | null; dueOn: string | null })[];
  /** Admins only (null for coaches): the client's login, and the coaches who work with them. */
  login: { userId: string; email: string; twoFactor: boolean; state: "invited" | "active" } | null | undefined;
  /** Admins only: the coaches and therapists who work with the client. */
  coaches: { userId: string; name: string; title: "coach" | "therapist" }[] | undefined;
  /** Admins only: the coaches and therapists who could be assigned, and the cohorts the client could join. */
  choices:
    | { team: { userId: string; name: string; title: "coach" | "therapist" }[]; cohorts: { id: string; name: string }[] }
    | undefined;
  /** Whether the client has a login, so a released report reaches them. */
  hasLogin: boolean;
  /** Name, email and phone (Admins, and coaches for their own clients). */
  details: { email: string | null; phone: string | null };
  /** Admins only (undefined for coaches): every change to the details, newest first. */
  detailHistory: DetailChange[] | undefined;
}

export interface DetailChange {
  field: "name" | "email" | "phone";
  oldValue: string | null;
  newValue: string | null;
  source: string;
  changedBy: string | null;
  changedAt: string;
}

/** Everything about one client in one place: details, cohorts, assessments and their status, and (for Admins) login and coaches. */
export async function getClientHub(clientId: string): Promise<ClientHub> {
  const session = await requireTeam();
  const isAdmin = session.role === "admin";
  const db = await userDatabase();
  id(clientId, "client");
  const client = await db
    .from("clients")
    .select("id, display_name, is_fake, created_at, cohort_members(cohorts(id, name, starts_on, ends_on))")
    .eq("id", clientId)
    .maybeSingle();
  if (client.error) throw new Error(`Could not load the client: ${client.error.message}`);
  if (!client.data) throw new NotFoundError("No such client.");
  const c = client.data as unknown as {
    id: string;
    display_name: string;
    is_fake: boolean;
    created_at: string;
    cohort_members: { cohorts: { id: string; name: string; starts_on: string; ends_on: string | null } }[];
  };

  const [assignments, progress, campaigns, users, coachClients, hasLogin, details, history, allCohorts, titleRows] =
    await Promise.all([
    db
      .from("assignments")
      .select("id, kind, subject_client_id, campaign_id, created_at, completed_at")
      .eq("subject_client_id", clientId)
      .order("created_at", { ascending: false }),
    progressById(db),
    db.from("campaigns").select("id, kind, due_on, cohort_id, cohorts(name)"),
    isAdmin
      ? db.from("app_users").select("user_id, role, display_name, client_id")
      : Promise.resolve({ data: [], error: null }),
    isAdmin
      ? db.from("coach_clients").select("coach_user_id, assigned_at").eq("client_id", clientId)
      : Promise.resolve({ data: [], error: null }),
    db.rpc("client_has_login", { p_client_id: clientId }),
    db.from("client_details").select("email, phone").eq("client_id", clientId).maybeSingle(),
    isAdmin
      ? db
          .from("client_detail_changes")
          .select("field, old_value, new_value, source, changed_by_name, changed_at")
          .eq("client_id", clientId)
          .order("id", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    isAdmin
      ? db.from("cohorts").select("id, name, starts_on").order("starts_on", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    isAdmin ? db.from("team_titles").select("user_id, title") : Promise.resolve({ data: [], error: null }),
  ]);
  if (details.error) throw new Error(`Could not load the client's details: ${details.error.message}`);
  const detailRow = details.data as { email: string | null; phone: string | null } | null;
  const campaignOf = new Map(
    (
      check(campaigns, "load the campaigns") as unknown as {
        id: string;
        kind: Kind;
        due_on: string | null;
        cohort_id: string;
        cohorts: { name: string };
      }[]
    ).map((k) => [k.id, k]),
  );

  let login: ClientHub["login"];
  let coaches: ClientHub["coaches"];
  let choices: ClientHub["choices"];
  if (isAdmin) {
    const userRows = check(users, "load the access levels") as {
      user_id: string;
      role: Role;
      display_name: string;
      client_id: string | null;
    }[];
    const own = userRows.find((u) => u.client_id === clientId);
    if (own) {
      const [user, factors] = await Promise.all([
        loginAdmin().getUserById(own.user_id),
        loginAdmin().mfa.listFactors({ userId: own.user_id }),
      ]);
      if (user.error) throw new Error(`Could not load the login: ${user.error.message}`);
      login = {
        userId: own.user_id,
        email: user.data.user?.email ?? "",
        twoFactor: (factors.data?.factors ?? []).some((f) => f.status === "verified"),
        state: user.data.user?.email_confirmed_at ? "active" : "invited",
      };
    } else {
      login = null;
    }
    const titleOf = new Map(
      (check(titleRows, "load the team's labels") as { user_id: string; title: "coach" | "therapist" }[]).map((t) => [
        t.user_id,
        t.title,
      ]),
    );
    coaches = (check(coachClients, "load the coaches") as { coach_user_id: string; assigned_at: string }[])
      .sort((x, y) => x.assigned_at.localeCompare(y.assigned_at))
      .map((k) => ({
        userId: k.coach_user_id,
        name: userRows.find((u) => u.user_id === k.coach_user_id)?.display_name ?? "Unknown",
        title: titleOf.get(k.coach_user_id) ?? "coach",
      }));
    const assigned = new Set(coaches.map((k) => k.userId));
    const joined = new Set(c.cohort_members.map((m) => m.cohorts.id));
    choices = {
      team: userRows
        .filter((u) => u.role === "coach" && !assigned.has(u.user_id))
        .map((u) => ({ userId: u.user_id, name: u.display_name, title: titleOf.get(u.user_id) ?? "coach" }))
        .sort((x, y) => x.name.localeCompare(y.name)),
      cohorts: (check(allCohorts, "load the cohorts") as { id: string; name: string }[])
        .filter((k) => !joined.has(k.id))
        .map((k) => ({ id: k.id, name: k.name })),
    };
  }

  return {
    id: c.id,
    name: c.display_name,
    isFake: c.is_fake,
    addedAt: c.created_at,
    details: { email: detailRow?.email ?? null, phone: detailRow?.phone ?? null },
    detailHistory: isAdmin
      ? (
          check(history, "load the history of the details") as {
            field: DetailChange["field"];
            old_value: string | null;
            new_value: string | null;
            source: string;
            changed_by_name: string | null;
            changed_at: string;
          }[]
        ).map((h) => ({
          field: h.field,
          oldValue: h.old_value,
          newValue: h.new_value,
          source: h.source,
          changedBy: h.changed_by_name,
          changedAt: h.changed_at,
        }))
      : undefined,
    cohorts: c.cohort_members
      .map((m) => ({
        id: m.cohorts.id,
        name: m.cohorts.name,
        startsOn: m.cohorts.starts_on,
        endsOn: m.cohorts.ends_on,
      }))
      .sort((x, y) => y.startsOn.localeCompare(x.startsOn)),
    assessments: (check(assignments, "load the assessments") as AssignmentRow[]).map((a) => {
      const k = a.campaign_id ? campaignOf.get(a.campaign_id) : undefined;
      return {
        ...status(a, progress.get(a.id), k?.due_on ?? null),
        campaignLabel: k ? k.cohorts.name : null,
        cohortId: k?.cohort_id ?? null,
        dueOn: k?.due_on ?? null,
      };
    }),
    login,
    coaches,
    choices,
    hasLogin: hasLogin.data === true,
  };
}

// ---------------------------------------------------------------- needs attention

export interface AttentionItem {
  kind: "release" | "overdue" | "not-sent";
  clientId: string;
  clientName: string;
  /** Which assessment it is about. */
  assessment: Kind;
  /** The cohort it was sent through (null for an assessment sent outside a cohort). */
  cohort: string | null;
  /** The date that matters: submitted (release), due (overdue); null for not sent. */
  date: string | null;
  /** Where to act on it. */
  href: string;
}

/**
 * Admins: assessments that wait on the team (review item 1, rules agreed by
 * Mike on 4 Dec 2026): a report submitted but not released; an assessment
 * past its due date and not submitted; a client in a started campaign who
 * has not been sent it. (Invitations not accepted come from the logins.)
 */
export async function needsAttention(): Promise<AttentionItem[]> {
  await requireAdmin();
  const db = await userDatabase();
  const [clients, campaigns, members, assignments, releases] = await Promise.all([
    db.from("clients").select("id, display_name"),
    db.from("campaigns").select("id, cohort_id, kind, due_on, cohorts(name)"),
    db.from("cohort_members").select("cohort_id, client_id"),
    db.from("assignments").select("id, kind, subject_client_id, respondent_client_id, campaign_id, completed_at"),
    db.from("report_releases").select("assignment_id").is("withdrawn_at", null),
  ]);
  const nameOf = new Map(
    (check(clients, "load the clients") as { id: string; display_name: string }[]).map((c) => [c.id, c.display_name]),
  );
  const campaignRows = check(campaigns, "load the campaigns") as unknown as {
    id: string;
    cohort_id: string;
    kind: Kind;
    due_on: string | null;
    cohorts: { name: string };
  }[];
  const campaignOf = new Map(campaignRows.map((k) => [k.id, k]));
  const memberRows = check(members, "load the cohort members") as { cohort_id: string; client_id: string }[];
  const rows = check(assignments, "load the assessments") as {
    id: string;
    kind: Kind;
    subject_client_id: string;
    respondent_client_id: string;
    campaign_id: string | null;
    completed_at: string | null;
  }[];
  const released = new Set((check(releases, "load the releases") as { assignment_id: string }[]).map((r) => r.assignment_id));
  const items: AttentionItem[] = [];

  for (const a of rows) {
    const campaign = a.campaign_id ? campaignOf.get(a.campaign_id) : undefined;
    const clientName = nameOf.get(a.subject_client_id) ?? "Client";
    const about = { assessment: a.kind, cohort: campaign?.cohorts.name ?? null };
    if (a.completed_at && !released.has(a.id) && a.respondent_client_id === a.subject_client_id)
      items.push({
        kind: "release",
        clientId: a.subject_client_id,
        clientName,
        ...about,
        date: a.completed_at,
        href: `/team/report/${a.id}`,
      });
    else if (
      !a.completed_at &&
      stageOf({ completedAt: null, answered: 0, total: 0, lastSavedAt: null }, campaign?.due_on ?? null).overdue
    )
      items.push({
        kind: "overdue",
        clientId: a.subject_client_id,
        clientName,
        ...about,
        date: campaign!.due_on,
        href: campaign ? `/team/cohorts/${campaign.cohort_id}` : `/team/clients/${a.subject_client_id}`,
      });
  }

  for (const campaign of campaignRows) {
    for (const m of memberRows.filter((x) => x.cohort_id === campaign.cohort_id)) {
      if (rows.some((a) => a.campaign_id === campaign.id && a.subject_client_id === m.client_id)) continue;
      items.push({
        kind: "not-sent",
        clientId: m.client_id,
        clientName: nameOf.get(m.client_id) ?? "Client",
        assessment: campaign.kind,
        cohort: campaign.cohorts.name,
        date: null,
        href: `/team/cohorts/${campaign.cohort_id}`,
      });
    }
  }
  return items;
}
