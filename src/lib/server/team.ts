// The coach and therapist dashboard, notes and team messages (8 Dec 2026).
// Server only.
//
// Everything is read and written as the signed-in person, so the database's
// own rules decide what comes back: a coach gets only their own clients and
// conversations; an Admin gets any coach's dashboard, and every conversation
// about a client, but never a private conversation between two other people.

import "server-only";

import { notFound } from "next/navigation";

import { cardStage, stepsDone, type CardStage } from "../team/caseload.ts";
import { type AssessmentStatus, type AssignmentRow, progressById, status } from "./campaigns.ts";
import { deliverPendingEmails } from "./email.ts";
import { getSession, requireTeam, type Session } from "./session.ts";
import { userDatabase } from "./supabase.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A reason shown back to the person (a note without a subject, for example). */
export class TeamError extends Error {
  name = "TeamError";
}

function check<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`Could not ${what}: ${result.error.message}`);
  return (result.data ?? []) as NonNullable<T>;
}

export type TeamRole = "admin" | "coach";

/** What a team member is: Admin, Coach or Therapist (a coach-level login is one or the other; Mike, 9 Dec 2026). */
export type TeamTitle = "admin" | "coach" | "therapist";

export interface TeamPerson {
  userId: string;
  name: string;
  role: TeamRole;
  title: TeamTitle;
}

/** Everyone on the team, by login. */
export async function teamDirectory(): Promise<TeamPerson[]> {
  await requireTeam();
  const db = await userDatabase();
  const rows = check(await db.rpc("team_directory"), "load the team") as {
    user_id: string;
    display_name: string;
    role: TeamRole;
    title: TeamTitle;
  }[];
  return rows.map((r) => ({ userId: r.user_id, name: r.display_name, role: r.role, title: r.title }));
}

// ---------------------------------------------------------------- notes and messages

export interface Note {
  id: string;
  subject: string;
  body: string;
  authorId: string | null;
  authorName: string;
  authorRole: TeamRole;
  /** The author's label now (Admin, Coach or Therapist), from the team directory. */
  authorTitle: TeamTitle;
  at: string;
}

export interface Message {
  id: string;
  authorId: string | null;
  authorName: string;
  authorRole: TeamRole;
  authorTitle: TeamTitle;
  body: string;
  at: string;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  author_user_id: string | null;
  author_name: string;
  author_role: TeamRole;
  body: string;
  created_at: string;
}

/** Labels by login, for the authors of notes and messages. */
const titleMap = (team: TeamPerson[]) => new Map(team.map((p) => [p.userId, p.title]));
const titleFor = (titles: Map<string, TeamTitle>, id: string | null, role: TeamRole): TeamTitle =>
  (id ? titles.get(id) : undefined) ?? (role === "admin" ? "admin" : "coach");

const toMessage = (titles: Map<string, TeamTitle>) => (m: MessageRow): Message => ({
  id: m.id,
  authorId: m.author_user_id,
  authorName: m.author_name,
  authorRole: m.author_role,
  authorTitle: titleFor(titles, m.author_user_id, m.author_role),
  body: m.body,
  at: m.created_at,
});

const SUBJECT_MAX = 200;
const NOTE_MAX = 20000;
const MESSAGE_MAX = 5000;

export async function addNote(clientId: string, subject: string, body: string): Promise<void> {
  await requireTeam();
  if (!UUID.test(clientId)) throw new TeamError("No such client.");
  const s = subject.trim();
  const b = body.trim();
  if (!s) throw new TeamError("Give the note a subject.");
  if (!b) throw new TeamError("Write the note before saving it.");
  if (s.length > SUBJECT_MAX) throw new TeamError(`Keep the subject under ${SUBJECT_MAX} characters.`);
  if (b.length > NOTE_MAX) throw new TeamError(`Keep a note under ${NOTE_MAX.toLocaleString("en-GB")} characters.`);
  const db = await userDatabase();
  const done = await db.rpc("add_client_note", { p_client_id: clientId, p_subject: s, p_body: b });
  if (done.error) {
    if (done.error.message.includes("No such client")) throw new TeamError("No such client.");
    throw new Error(`Could not save the note: ${done.error.message}`);
  }
}

/** Writes a message about a client, or to one team member. Returns the conversation. */
export async function sendMessage(to: { clientId: string } | { userId: string }, body: string): Promise<string> {
  await requireTeam();
  const target = "clientId" in to ? to.clientId : to.userId;
  if (!UUID.test(target)) throw new TeamError("Choose who the message is for.");
  const b = body.trim();
  if (!b) throw new TeamError("Write the message before sending it.");
  if (b.length > MESSAGE_MAX) throw new TeamError(`Keep a message under ${MESSAGE_MAX.toLocaleString("en-GB")} characters.`);
  const db = await userDatabase();
  const sent = await db.rpc("send_message", {
    p_client_id: "clientId" in to ? to.clientId : null,
    p_to_user_id: "userId" in to ? to.userId : null,
    p_body: b,
  });
  if (sent.error) {
    const known = ["No such client.", "No such team member.", "Choose someone else to write to."].find((k) =>
      sent.error!.message.includes(k),
    );
    if (known) throw new TeamError(known);
    throw new Error(`Could not send the message: ${sent.error.message}`);
  }
  // The database queued an email alert for each reader without one waiting; send them now.
  await deliverPendingEmails();
  return sent.data as string;
}

/** The signed-in team member's label (Admin, Coach or Therapist). Never throws. */
export async function myTitle(): Promise<TeamTitle | null> {
  const session = await getSession();
  if (!session) return null;
  const db = await userDatabase();
  const titled = await db.rpc("team_title_of", { p_user_id: session.userId });
  return titled.error ? null : ((titled.data as TeamTitle | null) ?? null);
}

/** How many conversations hold a message the signed-in team member has not read. Never throws. */
export async function unreadCount(): Promise<number> {
  const db = await userDatabase();
  const counted = await db.rpc("unread_conversations");
  if (counted.error) {
    console.error(`Could not count unread conversations: ${counted.error.message}`);
    return 0;
  }
  return Number(counted.data ?? 0);
}

export async function markRead(conversationId: string): Promise<void> {
  if (!UUID.test(conversationId)) return;
  const db = await userDatabase();
  const done = await db.rpc("mark_conversation_read", { p_conversation_id: conversationId });
  if (done.error && !done.error.message.includes("No such conversation"))
    throw new Error(`Could not mark the conversation read: ${done.error.message}`);
}

// ---------------------------------------------------------------- conversations

export interface ConversationSummary {
  id: string;
  /** About a client, or (null) a private conversation between two people. */
  clientId: string | null;
  clientName: string | null;
  /** For a private conversation: the other person. */
  other: TeamPerson | null;
  last: Message;
  count: number;
  /** Something new since the viewer last read it. */
  unread: boolean;
}

interface ConversationRow {
  id: string;
  client_id: string | null;
  member_a: string | null;
  member_b: string | null;
  clients: { display_name: string } | null;
}

/**
 * Conversations the viewer may read, newest first. With `forUserId`, only
 * those that person takes part in: their clients' conversations and their
 * own private ones (an Admin looking at a coach sees only the private
 * conversations the Admin is in).
 */
export async function listConversations(
  viewer: Session,
  options: { forUserId?: string; clientIds?: string[] } = {},
): Promise<ConversationSummary[]> {
  const db = await userDatabase();
  const [convs, reads, team] = await Promise.all([
    db.from("conversations").select("id, client_id, member_a, member_b, clients(display_name)"),
    db.from("conversation_reads").select("conversation_id, read_at").eq("user_id", viewer.userId),
    teamDirectory(),
  ]);
  let rows = check(convs, "load the conversations") as unknown as ConversationRow[];
  if (options.forUserId) {
    const who = options.forUserId;
    const clients = new Set(options.clientIds ?? []);
    rows = rows.filter((c) => (c.client_id ? clients.has(c.client_id) : who === c.member_a || who === c.member_b));
  }
  if (rows.length === 0) return [];
  const messages = await db
    .from("messages")
    .select("id, conversation_id, author_user_id, author_name, author_role, body, created_at")
    .in(
      "conversation_id",
      rows.map((r) => r.id),
    )
    .order("created_at", { ascending: false });
  const all = check(messages, "load the messages") as MessageRow[];
  const readAt = new Map(
    (check(reads, "load what you have read") as { conversation_id: string; read_at: string }[]).map((r) => [r.conversation_id, r.read_at]),
  );
  const person = new Map(team.map((p) => [p.userId, p]));
  const out: ConversationSummary[] = [];
  for (const c of rows) {
    const mine = all.filter((m) => m.conversation_id === c.id);
    if (mine.length === 0) continue;
    const otherId = c.client_id ? null : c.member_a === viewer.userId ? c.member_b : c.member_a;
    const fromOthers = mine.find((m) => m.author_user_id !== viewer.userId);
    const read = readAt.get(c.id);
    out.push({
      id: c.id,
      clientId: c.client_id,
      clientName: c.clients?.display_name ?? null,
      other: otherId
        ? (person.get(otherId) ?? {
            userId: otherId,
            name: mine.find((m) => m.author_user_id === otherId)?.author_name ?? "A former team member",
            role: "coach",
            title: "coach",
          })
        : null,
      last: toMessage(titleMap(team))(mine[0]),
      count: mine.length,
      unread: !!fromOthers && (!read || fromOthers.created_at > read),
    });
  }
  return out.sort((x, y) => y.last.at.localeCompare(x.last.at));
}

/** One conversation's messages, oldest first, and marks it read for the viewer. */
export async function openConversation(conversationId: string): Promise<{
  summary: Omit<ConversationSummary, "last" | "count" | "unread">;
  messages: Message[];
}> {
  const session = await requireTeam();
  if (!UUID.test(conversationId)) notFound();
  const db = await userDatabase();
  const [conv, msgs, team] = await Promise.all([
    db.from("conversations").select("id, client_id, member_a, member_b, clients(display_name)").eq("id", conversationId).maybeSingle(),
    db
      .from("messages")
      .select("id, conversation_id, author_user_id, author_name, author_role, body, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at"),
    teamDirectory(),
  ]);
  if (conv.error) throw new Error(`Could not load the conversation: ${conv.error.message}`);
  if (!conv.data) notFound();
  const c = conv.data as unknown as ConversationRow;
  const rows = check(msgs, "load the messages") as MessageRow[];
  await markRead(conversationId);
  const otherId = c.client_id ? null : c.member_a === session.userId ? c.member_b : c.member_a;
  return {
    summary: {
      id: c.id,
      clientId: c.client_id,
      clientName: c.clients?.display_name ?? null,
      other: otherId
        ? (team.find((p) => p.userId === otherId) ?? {
            userId: otherId,
            name: rows.find((m) => m.author_user_id === otherId)?.author_name ?? "A former team member",
            role: "coach",
            title: "coach",
          })
        : null,
    },
    messages: rows.map(toMessage(titleMap(team))),
  };
}

/** A private conversation with this person, if one exists. */
export async function directConversationWith(viewer: Session, userId: string): Promise<string | null> {
  if (!UUID.test(userId)) return null;
  const [a, b] = [viewer.userId, userId].sort();
  const db = await userDatabase();
  const row = await db.from("conversations").select("id").eq("member_a", a).eq("member_b", b).maybeSingle();
  if (row.error) throw new Error(`Could not load the conversation: ${row.error.message}`);
  return row.data?.id ?? null;
}

// ---------------------------------------------------------------- a coach's dashboard

export interface CaseloadClient {
  id: string;
  name: string;
  cohorts: string[];
  assignedAt: string;
  /** How many of the seven programme steps are done, in order. */
  stepsDone: number;
  stage: CardStage;
  /** The assessment the stage is about. */
  current: AssessmentStatus | null;
  lastNoteAt: string | null;
  messages: number;
  /** Other coaches and therapists working with this client. */
  alsoWith: string[];
}

export interface Activity {
  kind: "note" | "message" | "release" | "reminder" | "submitted";
  at: string;
  clientId: string | null;
  clientName: string | null;
  actorName: string | null;
  detail: string | null;
}

export interface Dashboard {
  person: {
    userId: string;
    name: string;
    email: string;
    since: string | null;
    /** Coach or Therapist. */
    title: TeamTitle;
    /** Admins only: the login's state. */
    login?: { state: string; twoFactor: boolean };
  };
  /** True when the coach is looking at their own dashboard. */
  own: boolean;
  clients: CaseloadClient[];
  cohorts: string[];
  conversations: ConversationSummary[];
  activity: Activity[];
}

/**
 * A coach's dashboard: their own (a coach) or any coach's (an Admin). The
 * clients, conversations and activity come from the database as the viewer.
 */
export async function getDashboard(coachId: string): Promise<Dashboard> {
  const session = await requireTeam();
  if (!UUID.test(coachId)) notFound();
  const own = session.role === "coach" && session.userId === coachId;
  if (!own && session.role !== "admin") notFound();
  const db = await userDatabase();

  let person: Dashboard["person"];
  if (own) {
    person = { userId: coachId, name: session.displayName ?? session.email, email: session.email, since: null, title: "coach" };
  } else {
    const logins = check(await db.rpc("team_logins"), "list the logins") as {
      user_id: string;
      email: string;
      display_name: string;
      role: string;
      state: string;
      two_factor: boolean;
    }[];
    const login = logins.find((l) => l.user_id === coachId && l.role === "coach" && l.state !== "removed");
    if (!login) notFound();
    person = {
      userId: coachId,
      name: login.display_name,
      email: login.email,
      since: null,
      title: "coach",
      login: { state: login.state, twoFactor: login.two_factor },
    };
  }
  const titled = await db.rpc("team_title_of", { p_user_id: coachId });
  if (!titled.error && (titled.data === "coach" || titled.data === "therapist")) person.title = titled.data;

  const [links, totals, activity] = await Promise.all([
    db.from("coach_clients").select("client_id, assigned_at").eq("coach_user_id", coachId),
    db.rpc("team_member_totals", { p_user_id: coachId }),
    db.rpc("team_activity", { p_user_id: coachId, p_limit: 60 }),
  ]);
  const linkRows = check(links, "load the coach's clients") as { client_id: string; assigned_at: string }[];
  const ids = linkRows.map((l) => l.client_id);
  const total = (check(totals, "load the totals") as {
    clients: number;
    reports_released: number;
    notes: number;
    messages: number;
    since: string | null;
  }[])[0];
  person.since = total?.since ?? null;

  const [clients, assignments, progress, campaigns, notes, team, conversations] = await Promise.all([
    ids.length
      ? db.from("clients").select("id, display_name, cohort_members(cohorts(name))").in("id", ids).order("display_name")
      : Promise.resolve({ data: [], error: null }),
    ids.length
      ? db
          .from("assignments")
          .select("id, kind, subject_client_id, campaign_id, created_at, completed_at")
          .in("subject_client_id", ids)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    progressById(db),
    db.from("campaigns").select("id, due_on"),
    ids.length
      ? db.from("client_notes").select("client_id, created_at").in("client_id", ids).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    Promise.all(
      ids.map(async (id) => {
        const r = await db.rpc("client_team", { p_client_id: id });
        return [id, check(r, "load who works with the client") as { user_id: string; display_name: string }[]] as const;
      }),
    ),
    listConversations(session, { forUserId: coachId, clientIds: ids }),
  ]);

  const dueOf = new Map((check(campaigns, "load the campaigns") as { id: string; due_on: string | null }[]).map((k) => [k.id, k.due_on]));
  const rows = check(assignments, "load the assessments") as AssignmentRow[];
  const noteRows = check(notes, "load the notes") as { client_id: string; created_at: string }[];
  const teamOf = new Map(team);
  const assignedAt = new Map(linkRows.map((l) => [l.client_id, l.assigned_at]));
  const cohortNames = new Set<string>();

  const caseload: CaseloadClient[] = (
    check(clients, "load the clients") as unknown as { id: string; display_name: string; cohort_members: { cohorts: { name: string } }[] }[]
  ).map((c) => {
    const mine = rows.filter((a) => a.subject_client_id === c.id);
    const st = (a: AssignmentRow | undefined) =>
      a ? status(a, progress.get(a.id), a.campaign_id ? (dueOf.get(a.campaign_id) ?? null) : null) : null;
    const pre = st(mine.find((a) => a.kind === "pre"));
    const post = st(mine.find((a) => a.kind === "post"));
    const current = post ?? pre;
    const cohorts = c.cohort_members.map((m) => m.cohorts.name).sort();
    cohorts.forEach((n) => cohortNames.add(n));
    return {
      id: c.id,
      name: c.display_name,
      cohorts,
      assignedAt: assignedAt.get(c.id) ?? "",
      stepsDone: stepsDone(pre, post),
      stage: cardStage(current),
      current,
      lastNoteAt: noteRows.find((n) => n.client_id === c.id)?.created_at ?? null,
      messages: conversations.find((k) => k.clientId === c.id)?.count ?? 0,
      alsoWith: (teamOf.get(c.id) ?? []).filter((p) => p.user_id !== coachId).map((p) => p.display_name),
    };
  });

  return {
    person,
    own,
    clients: caseload,
    cohorts: [...cohortNames].sort(),
    conversations,
    activity: (
      check(activity, "load the recent activity") as {
        kind: Activity["kind"];
        at: string;
        client_id: string | null;
        client_name: string | null;
        actor_name: string | null;
        detail: string | null;
      }[]
    ).map((a) => ({
      kind: a.kind,
      at: a.at,
      clientId: a.client_id,
      clientName: a.client_name,
      actorName: a.actor_name,
      detail: a.detail,
    })),
  };
}

// ---------------------------------------------------------------- one client, from a coach's dashboard

export interface ClientWork {
  notes: Note[];
  conversationId: string | null;
  messages: Message[];
  /** The coaches and therapists working with the client, then the Admins. */
  team: (TeamPerson & { since: string | null })[];
  hasLogin: boolean;
}

/** The notes, the team's conversation and who works with one client. Marks the conversation read. */
export async function getClientWork(clientId: string): Promise<ClientWork> {
  await requireTeam();
  if (!UUID.test(clientId)) notFound();
  const db = await userDatabase();
  const [notes, conv, coaches, directory, login] = await Promise.all([
    db
      .from("client_notes")
      .select("id, subject, body, author_user_id, author_name, author_role, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false }),
    db.from("conversations").select("id").eq("client_id", clientId).maybeSingle(),
    db.rpc("client_team", { p_client_id: clientId }),
    teamDirectory(),
    db.rpc("client_has_login", { p_client_id: clientId }),
  ]);
  if (conv.error) throw new Error(`Could not load the conversation: ${conv.error.message}`);
  const conversationId = (conv.data as { id: string } | null)?.id ?? null;
  let messages: Message[] = [];
  if (conversationId) {
    const rows = await db
      .from("messages")
      .select("id, conversation_id, author_user_id, author_name, author_role, body, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at");
    messages = (check(rows, "load the messages") as MessageRow[]).map(toMessage(titleMap(directory)));
    await markRead(conversationId);
  }
  const coachRows = check(coaches, "load who works with the client") as {
    user_id: string;
    display_name: string;
    assigned_at: string;
    title: "coach" | "therapist";
  }[];
  const titles = titleMap(directory);
  return {
    notes: (
      check(notes, "load the notes") as {
        id: string;
        subject: string;
        body: string;
        author_user_id: string | null;
        author_name: string;
        author_role: TeamRole;
        created_at: string;
      }[]
    ).map((n) => ({
      id: n.id,
      subject: n.subject,
      body: n.body,
      authorId: n.author_user_id,
      authorName: n.author_name,
      authorRole: n.author_role,
      authorTitle: titleFor(titles, n.author_user_id, n.author_role),
      at: n.created_at,
    })),
    conversationId,
    messages,
    team: [
      ...coachRows.map((c) => ({
        userId: c.user_id,
        name: c.display_name,
        role: "coach" as const,
        title: c.title,
        since: c.assigned_at,
      })),
      ...directory.filter((p) => p.role === "admin").map((p) => ({ ...p, since: null })),
    ],
    hasLogin: login.data === true,
  };
}
