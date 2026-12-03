// The email template library: the six built-in emails (with any wording an
// Admin has saved instead of the original), the emails Admins have added,
// and the custom merge tags. Server only.

import "server-only";

import { cleanDoc, DocError, type Doc } from "../email/doc.ts";
import { isTestAddress, readEmailSettings } from "../email/settings.ts";
import {
  build,
  BUILT_IN_KINDS,
  BUILT_IN_NAME,
  checkCustomTag,
  CUSTOM_TAG_LIMITS,
  EMAIL_FILE,
  checkTemplate,
  DEFAULT_TEMPLATES,
  isBuiltIn,
  siteLinks,
  type BuiltInKind,
  type Context,
  type CustomTag,
  type Template,
} from "../email/templates.ts";
import { deliverPendingEmails } from "./email.ts";
import { requireAdmin } from "./session.ts";
import { userDatabase } from "./supabase.ts";

import type { SupabaseClient } from "@supabase/supabase-js";

export interface LibraryEmail extends Template {
  /** The built-in email's kind, or the id of an email an Admin added. */
  id: string;
  context: Context;
  name: string;
  /** Set when an Admin has changed or written it. */
  edited: { by: string | null; at: string } | null;
}

export interface Library {
  builtIn: Record<BuiltInKind, LibraryEmail>;
  added: LibraryEmail[];
  tags: (CustomTag & { edited: { by: string | null; at: string } })[];
}

export class LibraryError extends Error {
  name = "LibraryError";
}

interface Row {
  id: string;
  built_in: BuiltInKind | null;
  name: string | null;
  subject: string;
  body: Doc;
  updated_by_name: string | null;
  updated_at: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The whole library. Never throws: if the saved wording cannot be read, the
 * original wording is used (and the problem logged), so emails still go out.
 */
export async function loadLibrary(db?: SupabaseClient): Promise<Library> {
  const builtIn = Object.fromEntries(
    BUILT_IN_KINDS.map((k) => [
      k,
      { id: k, context: k, name: BUILT_IN_NAME[k], ...DEFAULT_TEMPLATES[k], edited: null },
    ]),
  ) as Record<BuiltInKind, LibraryEmail>;
  const library: Library = { builtIn, added: [], tags: [] };
  try {
    const connection = db ?? (await userDatabase());
    const [rows, tags] = await Promise.all([
      connection
        .from("email_templates")
        .select("id, built_in, name, subject, body, updated_by_name, updated_at")
        .order("created_at"),
      connection
        .from("email_merge_tags")
        .select("name, value, kind, file_name, updated_by_name, updated_at")
        .order("name"),
    ]);
    if (rows.error) throw new Error(rows.error.message);
    if (tags.error) throw new Error(tags.error.message);
    for (const r of (rows.data ?? []) as Row[]) {
      const body = safeDoc(r.body);
      if (!body) continue;
      const edited = { by: r.updated_by_name, at: r.updated_at };
      if (r.built_in && isBuiltIn(r.built_in))
        builtIn[r.built_in] = { ...builtIn[r.built_in], subject: r.subject, body, edited };
      else if (!r.built_in)
        library.added.push({
          id: r.id,
          context: "custom",
          name: r.name ?? "Untitled",
          subject: r.subject,
          body,
          edited,
        });
    }
    library.tags = (tags.data ?? []).map((t) => ({
      name: t.name,
      value: t.value,
      kind: t.kind ?? "text",
      fileName: t.file_name,
      edited: { by: t.updated_by_name, at: t.updated_at },
    }));
  } catch (error) {
    console.error(
      `Could not read the email library; using the original wording: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return library;
}

function safeDoc(body: unknown): Doc | null {
  try {
    return cleanDoc(body);
  } catch {
    return null;
  }
}

/** One email from the library, by built-in kind or by id; null if there is none. */
export async function libraryEmail(id: string): Promise<{ email: LibraryEmail; library: Library } | null> {
  const library = await loadLibrary();
  if (isBuiltIn(id)) return { email: library.builtIn[id], library };
  const email = library.added.find((e) => e.id === id);
  return email ? { email, library } : null;
}

function parseBody(json: string): Doc {
  try {
    return cleanDoc(JSON.parse(json));
  } catch (error) {
    if (error instanceof DocError) throw new LibraryError(error.message);
    throw new LibraryError("The message could not be read. Please try again.");
  }
}

/** Admins: saves an email. id is a built-in kind, an added email's id, or "new". Returns the email's id. */
export async function saveLibraryEmail(
  id: string,
  input: { name: string; subject: string; body: string },
): Promise<string> {
  await requireAdmin();
  const db = await userDatabase();
  const library = await loadLibrary(db);
  const template: Template = { subject: input.subject.trim(), body: parseBody(input.body) };
  const builtIn = isBuiltIn(id);
  if (!builtIn && id !== "new" && !library.added.some((e) => e.id === id))
    throw new LibraryError("There is no such email.");
  const name = builtIn ? undefined : input.name.trim();
  const problems = checkTemplate(builtIn ? id : "custom", template, library.tags, name);
  if (problems.length) throw new LibraryError(problems.join(" "));

  if (builtIn) {
    const existing = await db.from("email_templates").select("id").eq("built_in", id).maybeSingle();
    if (existing.error) throw new LibraryError(`The email could not be saved: ${existing.error.message}`);
    const saved = existing.data
      ? await db
          .from("email_templates")
          .update({ subject: template.subject, body: template.body })
          .eq("id", existing.data.id)
      : await db.from("email_templates").insert({ built_in: id, subject: template.subject, body: template.body });
    if (saved.error) throw new LibraryError(`The email could not be saved: ${saved.error.message}`);
    return id;
  }
  if (id === "new") {
    const saved = await db
      .from("email_templates")
      .insert({ name, subject: template.subject, body: template.body })
      .select("id")
      .single();
    if (saved.error) throw new LibraryError(`The email could not be saved: ${saved.error.message}`);
    return saved.data.id as string;
  }
  const saved = await db
    .from("email_templates")
    .update({ name, subject: template.subject, body: template.body })
    .eq("id", id);
  if (saved.error) throw new LibraryError(`The email could not be saved: ${saved.error.message}`);
  return id;
}

/** Admins: deletes an email an Admin added, or puts a built-in email back to its original wording. */
export async function deleteLibraryEmail(id: string): Promise<void> {
  await requireAdmin();
  if (!isBuiltIn(id) && !UUID.test(id)) throw new LibraryError("There is no such email.");
  const db = await userDatabase();
  const done = isBuiltIn(id)
    ? await db.from("email_templates").delete().eq("built_in", id)
    : await db.from("email_templates").delete().eq("id", id).is("built_in", null);
  if (done.error) throw new LibraryError(`That could not be done: ${done.error.message}`);
}

const FILE_BUCKET = "email-files";

/** A safe stored name for an uploaded file: letters, numbers, dots, hyphens. */
function storedName(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext =
    dot > 0
      ? name
          .slice(dot + 1)
          .replace(/[^A-Za-z0-9]/g, "")
          .slice(0, 8)
      : "";
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);
  return `${stem || "file"}${ext ? `.${ext}` : ""}`;
}

/** Problems with a file an Admin wants to upload. */
export function checkEmailFile(file: { name: string; size: number; type: string }): string[] {
  const problems: string[] = [];
  if (file.size === 0) problems.push("That file is empty.");
  if (file.size > EMAIL_FILE.maxBytes)
    problems.push(
      `A file can be at most ${EMAIL_FILE.maxBytes / 1024 / 1024} MB; that one is ${(file.size / 1024 / 1024).toFixed(1)} MB.`,
    );
  if (!EMAIL_FILE.types[file.type])
    problems.push("That kind of file cannot be added. Use a PDF, Word, PowerPoint, Excel, text, CSV or image file.");
  return problems;
}

/**
 * Admins: saves a custom merge tag: a new one, or new words, web address or
 * file for one. A file is uploaded first; if the merge tag then cannot be
 * saved, the upload is removed again. A replaced file is removed.
 */
export async function saveMergeTag(tag: CustomTag, isNew: boolean, file?: File | null): Promise<void> {
  await requireAdmin();
  const name = tag.name.trim().toLowerCase().replace(/\s+/g, " ");
  const db = await userDatabase();

  let kind = tag.kind ?? "text";
  let oldPath: string | null = null;
  if (!isNew) {
    const existing = await db.from("email_merge_tags").select("kind, file_path").eq("name", name).maybeSingle();
    if (existing.error) throw new LibraryError(`The merge tag could not be saved: ${existing.error.message}`);
    if (!existing.data) throw new LibraryError(`There is no merge tag called {${name}}.`);
    kind = existing.data.kind;
    oldPath = existing.data.file_path;
  }

  const upload = kind === "file" && file && file.size > 0 ? file : null;
  const clean: CustomTag = {
    name,
    kind,
    value: kind === "file" ? "https://pending" : tag.value.trim(),
    fileName: kind === "file" ? (upload?.name ?? "").trim().slice(0, CUSTOM_TAG_LIMITS.fileName) : null,
  };
  const problems = checkCustomTag(clean);
  if (upload) problems.push(...checkEmailFile(upload));
  if (problems.length) throw new LibraryError(problems.join(" "));

  let path: string | null = null;
  if (upload) {
    path = `${crypto.randomUUID()}/${storedName(upload.name)}`;
    const stored = await db.storage.from(FILE_BUCKET).upload(path, upload, { contentType: upload.type });
    if (stored.error) throw new LibraryError(`The file could not be uploaded: ${stored.error.message}`);
    clean.value = db.storage.from(FILE_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  const row = {
    value: clean.value,
    kind,
    file_name: kind === "file" ? clean.fileName : null,
    file_path: path,
  };
  const saved = isNew
    ? await db.from("email_merge_tags").insert({ name, ...row })
    : await db.from("email_merge_tags").update(row).eq("name", name);
  if (saved.error) {
    if (path) await db.storage.from(FILE_BUCKET).remove([path]);
    if (saved.error.code === "23505") throw new LibraryError(`There is already a merge tag called {${name}}.`);
    throw new LibraryError(`The merge tag could not be saved: ${saved.error.message}`);
  }
  if (oldPath && path) await removeFile(db, oldPath);
}

async function removeFile(db: SupabaseClient, path: string): Promise<void> {
  const removed = await db.storage.from(FILE_BUCKET).remove([path]);
  if (removed.error) console.error(`Could not remove the file ${path}: ${removed.error.message}`);
}

/** Admins: deletes a custom merge tag (and its file), unless an email still uses it. */
export async function deleteMergeTag(name: string): Promise<void> {
  await requireAdmin();
  const library = await loadLibrary();
  const users = [...Object.values(library.builtIn), ...library.added].filter(
    (e) => JSON.stringify(e.body).includes(`"tag":"${name}"`) || e.subject.includes(`{${name}}`),
  );
  if (users.length)
    throw new LibraryError(
      `{${name}} is still used in ${users.map((u) => u.name).join(", ")}. Take it out of ${users.length === 1 ? "that email" : "those emails"} first.`,
    );
  const db = await userDatabase();
  const done = await db.from("email_merge_tags").delete().eq("name", name).select("file_path");
  if (done.error) throw new LibraryError(`The merge tag could not be deleted: ${done.error.message}`);
  const path = done.data?.[0]?.file_path;
  if (path) await removeFile(db, path);
}

// ---------------------------------------------------------------- sending an added email

export interface SendChoice {
  cohorts: {
    id: string;
    name: string;
    startsOn: string;
    endsOn: string | null;
    members: { clientId: string; name: string; email: string | null }[];
  }[];
}

/** Admins: the cohorts and their members, and who among them has a login to email. */
export async function sendChoices(): Promise<SendChoice> {
  await requireAdmin();
  const db = await userDatabase();
  const [cohorts, members, clients, logins] = await Promise.all([
    db.from("cohorts").select("id, name, starts_on, ends_on").order("starts_on", { ascending: false }),
    db.from("cohort_members").select("cohort_id, client_id"),
    db.from("clients").select("id, display_name"),
    db.rpc("team_logins"),
  ]);
  for (const r of [cohorts, members, clients, logins])
    if (r.error) throw new Error(`Could not load the cohorts: ${r.error.message}`);
  const name = new Map((clients.data ?? []).map((c: { id: string; display_name: string }) => [c.id, c.display_name]));
  const email = new Map(
    ((logins.data ?? []) as { client_id: string | null; email: string; state: string }[])
      .filter((l) => l.client_id && l.state !== "removed")
      .map((l) => [l.client_id!, l.email]),
  );
  return {
    cohorts: (cohorts.data ?? []).map((c: { id: string; name: string; starts_on: string; ends_on: string | null }) => ({
      id: c.id,
      name: c.name,
      startsOn: c.starts_on,
      endsOn: c.ends_on,
      members: (members.data ?? [])
        .filter((m: { cohort_id: string }) => m.cohort_id === c.id)
        .map((m: { client_id: string }) => ({
          clientId: m.client_id,
          name: name.get(m.client_id) ?? "Unknown",
          email: email.get(m.client_id) ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    })),
  };
}

/** Admins: sends an added email to some members of a cohort. Returns how many were queued; delivery follows straight away. */
export async function sendLibraryEmail(
  templateId: string,
  cohortId: string,
  clientIds: string[],
): Promise<{ queued: number; sent: number; held: number; configured: boolean }> {
  await requireAdmin();
  if (!UUID.test(templateId) || !UUID.test(cohortId)) throw new LibraryError("Choose an email and a cohort.");
  const ids = [...new Set(clientIds)].filter((id) => UUID.test(id));
  if (ids.length === 0) throw new LibraryError("Choose at least one person.");
  const library = await loadLibrary();
  const template = library.added.find((e) => e.id === templateId);
  if (!template) throw new LibraryError("There is no such email in the library.");
  const problems = checkTemplate("custom", template, library.tags, template.name);
  if (problems.length) throw new LibraryError(`Fix the email before sending it: ${problems.join(" ")}`);
  const cohort = (await sendChoices()).cohorts.find((c) => c.id === cohortId);
  if (!cohort) throw new LibraryError("There is no such cohort.");
  const { siteUrl } = readEmailSettings(process.env);
  const emails = ids.map((clientId) => {
    const member = cohort.members.find((m) => m.clientId === clientId);
    if (!member?.email) throw new LibraryError("Everyone chosen must be a member of the cohort with a login.");
    const built = build(
      template,
      {
        toName: member.name,
        clientName: member.name,
        cohortName: cohort.name,
        cohortDates: { startsOn: cohort.startsOn, endsOn: cohort.endsOn },
      },
      library.tags,
      siteLinks(siteUrl),
    );
    return { client_id: clientId, subject: built.subject, text: built.text, html: built.html };
  });
  const db = await userDatabase();
  const queued = await db.rpc("queue_custom_emails", {
    p_template_id: templateId,
    p_cohort_id: cohortId,
    p_emails: emails,
  });
  if (queued.error) throw new LibraryError(queued.error.message);
  const delivered = await deliverPendingEmails();
  // Counted for this send only: delivery may also clear other waiting emails.
  const queuedCount = queued.data as number;
  const held = ids.filter((id) => isTestAddress(cohort.members.find((m) => m.clientId === id)?.email ?? "")).length;
  return {
    queued: queuedCount,
    sent: Math.min(delivered.sent, queuedCount - held),
    held,
    configured: delivered.configured,
  };
}
