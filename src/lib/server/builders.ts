// The builders (build step 8): reading and changing question sets, narrative
// libraries and domain names. Server only, Admins only. Every change runs as
// the signed-in Admin, and the database's own rules (locked question sets
// never change; narrative wording can change at any time, recorded, but a
// published library keeps its shape) decide what is allowed.

import "server-only";

import {
  ContentError,
  cleanDomainName,
  cleanNarrative,
  cleanQuestion,
  cleanVersionLabel,
  databaseMessage,
} from "../content/builder.ts";
import { requireAdmin } from "./session.ts";
import { userDatabase } from "./supabase.ts";

import type { SupabaseClient } from "@supabase/supabase-js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export class NotFoundError extends Error {
  name = "NotFoundError";
}

function id(value: string, what: string): string {
  if (!UUID.test(value)) throw new ContentError(`No such ${what}.`);
  return value;
}

function check<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) {
    const plain = databaseMessage(result.error.message);
    if (plain) throw new ContentError(plain);
    throw new Error(`Could not ${what}: ${result.error.message}`);
  }
  if (result.data === null) throw new Error(`Could not ${what}: nothing came back.`);
  return result.data as NonNullable<T>;
}

/** For writes that return nothing. */
function done(result: { error: { message: string } | null }, what: string): void {
  if (result.error) {
    const plain = databaseMessage(result.error.message);
    if (plain) throw new ContentError(plain);
    throw new Error(`Could not ${what}: ${result.error.message}`);
  }
}

async function adminDatabase(): Promise<SupabaseClient> {
  await requireAdmin();
  return userDatabase();
}

// ---------------------------------------------------------------- shared content

export interface SectionInfo {
  id: string;
  name: string;
  domains: { id: string; name: string; highScoreIsHealthy: boolean }[];
}

async function sectionsWithDomains(db: SupabaseClient): Promise<SectionInfo[]> {
  const [sections, domains] = await Promise.all([
    db.from("sections").select("id, name, position").order("position"),
    db.from("domains").select("id, name, section_id, position, high_score_is_healthy").order("position"),
  ]);
  const ds = check(domains, "load the domains") as {
    id: string;
    name: string;
    section_id: string;
    high_score_is_healthy: boolean;
  }[];
  return (check(sections, "load the sections") as { id: string; name: string }[]).map((s) => ({
    id: s.id,
    name: s.name,
    domains: ds
      .filter((d) => d.section_id === s.id)
      .map((d) => ({ id: d.id, name: d.name, highScoreIsHealthy: d.high_score_is_healthy })),
  }));
}

// ---------------------------------------------------------------- overview

export interface QuestionSetSummary {
  id: string;
  name: string;
  version: number;
  locked: boolean;
  lockedAt: string | null;
  questionCount: number;
  basedOnVersion: number | null;
  campaigns: number;
}

export interface LibrarySummary {
  id: string;
  name: string;
  version: string;
  published: boolean;
  publishedAt: string | null;
  inUse: boolean;
  basedOnVersion: string | null;
}

export async function contentOverview(): Promise<{ sets: QuestionSetSummary[]; libraries: LibrarySummary[] }> {
  const db = await adminDatabase();
  const [sets, questions, campaigns, libraries, settings] = await Promise.all([
    db.from("question_sets").select("id, name, version, locked_at, based_on").order("version", { ascending: false }),
    db.from("questions").select("question_set_id"),
    db.from("campaigns").select("question_set_id"),
    db
      .from("narrative_libraries")
      .select("id, name, version, published_at, based_on, created_at")
      .order("created_at", { ascending: false }),
    db.from("content_settings").select("narrative_library_id").single(),
  ]);
  const setRows = check(sets, "load the question sets") as {
    id: string;
    name: string;
    version: number;
    locked_at: string | null;
    based_on: string | null;
  }[];
  const count = new Map<string, number>();
  for (const q of check(questions, "count the questions") as { question_set_id: string }[])
    count.set(q.question_set_id, (count.get(q.question_set_id) ?? 0) + 1);
  const used = new Map<string, number>();
  for (const c of check(campaigns, "load the campaigns") as { question_set_id: string }[])
    used.set(c.question_set_id, (used.get(c.question_set_id) ?? 0) + 1);
  const versionOf = new Map(setRows.map((s) => [s.id, s.version]));
  const libRows = check(libraries, "load the narrative libraries") as {
    id: string;
    name: string;
    version: string;
    published_at: string | null;
    based_on: string | null;
  }[];
  const inUse = (check(settings, "find the library in use") as { narrative_library_id: string }).narrative_library_id;
  const libVersionOf = new Map(libRows.map((l) => [l.id, l.version]));
  return {
    sets: setRows.map((s) => ({
      id: s.id,
      name: s.name,
      version: s.version,
      locked: s.locked_at !== null,
      lockedAt: s.locked_at,
      questionCount: count.get(s.id) ?? 0,
      basedOnVersion: s.based_on ? (versionOf.get(s.based_on) ?? null) : null,
      campaigns: used.get(s.id) ?? 0,
    })),
    libraries: libRows.map((l) => ({
      id: l.id,
      name: l.name,
      version: l.version,
      published: l.published_at !== null,
      publishedAt: l.published_at,
      inUse: l.id === inUse,
      basedOnVersion: l.based_on ? (libVersionOf.get(l.based_on) ?? null) : null,
    })),
  };
}

// ---------------------------------------------------------------- question sets

export interface BuilderQuestion {
  id: string;
  code: string;
  domainId: string;
  text: string;
  reverseScored: boolean;
  /** First or last in its report section, so it cannot move further that way. */
  first: boolean;
  last: boolean;
}

export interface QuestionSetDetail {
  id: string;
  name: string;
  version: number;
  locked: boolean;
  lockedAt: string | null;
  basedOnVersion: number | null;
  sections: (SectionInfo & { questions: BuilderQuestion[] })[];
  /** Domains with no question yet: the set cannot be used until each has one. */
  emptyDomains: string[];
  total: number;
}

export async function getQuestionSet(setId: string): Promise<QuestionSetDetail> {
  if (!UUID.test(setId)) throw new NotFoundError("No such question set.");
  const db = await adminDatabase();
  const set = await db
    .from("question_sets")
    .select("id, name, version, locked_at, based_on")
    .eq("id", setId)
    .maybeSingle();
  if (set.error) throw new Error(`Could not load the question set: ${set.error.message}`);
  if (!set.data) throw new NotFoundError("No such question set.");
  const s = set.data as {
    id: string;
    name: string;
    version: number;
    locked_at: string | null;
    based_on: string | null;
  };
  const [sections, questions, basedOn] = await Promise.all([
    sectionsWithDomains(db),
    db
      .from("questions")
      .select("id, code, domain_id, position, text, reverse_scored")
      .eq("question_set_id", setId)
      .order("position"),
    s.based_on
      ? db.from("question_sets").select("version").eq("id", s.based_on).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  const rows = check(questions, "load the questions") as {
    id: string;
    code: string;
    domain_id: string;
    text: string;
    reverse_scored: boolean;
  }[];
  const sectionOf = new Map(sections.flatMap((sec) => sec.domains.map((d) => [d.id, sec.id])));
  const withQuestions = sections.map((sec) => {
    const qs = rows.filter((q) => sectionOf.get(q.domain_id) === sec.id);
    return {
      ...sec,
      questions: qs.map((q, i) => ({
        id: q.id,
        code: q.code,
        domainId: q.domain_id,
        text: q.text,
        reverseScored: q.reverse_scored,
        first: i === 0,
        last: i === qs.length - 1,
      })),
    };
  });
  const used = new Set(rows.map((q) => q.domain_id));
  return {
    id: s.id,
    name: s.name,
    version: s.version,
    locked: s.locked_at !== null,
    lockedAt: s.locked_at,
    basedOnVersion: (basedOn.data as { version: number } | null)?.version ?? null,
    sections: withQuestions,
    emptyDomains: sections
      .flatMap((sec) => sec.domains)
      .filter((d) => !used.has(d.id))
      .map((d) => d.name),
    total: rows.length,
  };
}

/** Makes a draft copy of a question set; returns the draft's id. */
export async function createQuestionSetDraft(sourceId: string): Promise<string> {
  const db = await adminDatabase();
  return check(
    await db.rpc("create_question_set_draft", { p_source: id(sourceId, "question set") }),
    "make the draft",
  ) as string;
}

/**
 * Makes a draft question set live: it is locked for good and can then be
 * chosen for a cohort's campaign. Refused while any domain has no question.
 */
export async function publishQuestionSet(setId: string): Promise<void> {
  const db = await adminDatabase();
  done(await db.rpc("publish_question_set", { p_set: id(setId, "question set") }), "make the question set live");
}

export async function updateQuestion(
  questionId: string,
  input: { text: string; domainId: string; reverseScored: boolean },
): Promise<void> {
  const db = await adminDatabase();
  const result = await db
    .from("questions")
    .update({ text: cleanQuestion(input.text), domain_id: input.domainId, reverse_scored: input.reverseScored })
    .eq("id", id(questionId, "question"))
    .select("id");
  const rows = check(result, "save the question") as unknown[];
  if (rows.length !== 1) throw new ContentError("That question could not be saved.");
}

export async function addQuestion(setId: string, domainId: string, text: string): Promise<void> {
  const db = await adminDatabase();
  check(
    await db.rpc("add_question", { p_set: id(setId, "question set"), p_domain: domainId, p_text: cleanQuestion(text) }),
    "add the question",
  );
}

export async function removeQuestion(questionId: string): Promise<void> {
  const db = await adminDatabase();
  done(await db.rpc("remove_question", { p_question: id(questionId, "question") }), "remove the question");
}

export async function moveQuestion(questionId: string, direction: -1 | 1): Promise<void> {
  const db = await adminDatabase();
  done(
    await db.rpc("move_question", { p_question: id(questionId, "question"), p_direction: direction }),
    "move the question",
  );
}

export async function deleteQuestionSetDraft(setId: string): Promise<void> {
  const db = await adminDatabase();
  done(await db.rpc("delete_question_set_draft", { p_set: id(setId, "question set") }), "delete the draft");
}

// ---------------------------------------------------------------- narrative libraries

export interface LibraryDetail extends LibrarySummary {
  source: string | null;
  sections: (SectionInfo & { narratives: Record<string, string[]> })[];
  /** The latest change to each narrative's wording, by "domain:range". */
  changes: Record<string, { by: string | null; at: string }>;
}

export async function getLibrary(libraryId: string): Promise<LibraryDetail> {
  if (!UUID.test(libraryId)) throw new NotFoundError("No such narrative library.");
  const db = await adminDatabase();
  const lib = await db
    .from("narrative_libraries")
    .select("id, name, version, source, published_at, based_on")
    .eq("id", libraryId)
    .maybeSingle();
  if (lib.error) throw new Error(`Could not load the narrative library: ${lib.error.message}`);
  if (!lib.data) throw new NotFoundError("No such narrative library.");
  const l = lib.data as {
    id: string;
    name: string;
    version: string;
    source: string | null;
    published_at: string | null;
    based_on: string | null;
  };
  const [sections, narratives, settings, basedOn, changes] = await Promise.all([
    sectionsWithDomains(db),
    db.from("narratives").select("domain_id, score_range, body").eq("library_id", libraryId),
    db.from("content_settings").select("narrative_library_id").single(),
    l.based_on
      ? db.from("narrative_libraries").select("version").eq("id", l.based_on).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db
      .from("narrative_changes")
      .select("domain_id, score_range, changed_by_name, changed_at")
      .eq("library_id", libraryId)
      .order("changed_at", { ascending: false })
      .limit(1000),
  ]);
  const latest: LibraryDetail["changes"] = {};
  for (const c of check(changes, "load the record of changes") as {
    domain_id: string;
    score_range: number;
    changed_by_name: string | null;
    changed_at: string;
  }[]) {
    latest[`${c.domain_id}:${c.score_range}`] ??= { by: c.changed_by_name, at: c.changed_at };
  }
  const byDomain: Record<string, string[]> = {};
  for (const n of check(narratives, "load the narratives") as {
    domain_id: string;
    score_range: number;
    body: string;
  }[]) {
    (byDomain[n.domain_id] ??= ["", "", "", "", ""])[n.score_range - 1] = n.body;
  }
  return {
    id: l.id,
    name: l.name,
    version: l.version,
    source: l.source,
    published: l.published_at !== null,
    publishedAt: l.published_at,
    inUse:
      (check(settings, "find the library in use") as { narrative_library_id: string }).narrative_library_id === l.id,
    basedOnVersion: (basedOn.data as { version: string } | null)?.version ?? null,
    sections: sections.map((s) => ({
      ...s,
      narratives: Object.fromEntries(s.domains.map((d) => [d.id, byDomain[d.id] ?? ["", "", "", "", ""]])),
    })),
    changes: latest,
  };
}

export async function createLibraryDraft(sourceId: string, version: string): Promise<string> {
  const db = await adminDatabase();
  return check(
    await db.rpc("create_narrative_library_draft", {
      p_source: id(sourceId, "narrative library"),
      p_version: cleanVersionLabel(version),
    }),
    "make the draft",
  ) as string;
}

export async function updateNarrative(libraryId: string, domainId: string, range: number, body: string): Promise<void> {
  if (!Number.isInteger(range) || range < 1 || range > 5) throw new ContentError("No such score range.");
  const db = await adminDatabase();
  const result = await db
    .from("narratives")
    .update({ body: cleanNarrative(body) })
    .eq("library_id", id(libraryId, "narrative library"))
    .eq("domain_id", domainId)
    .eq("score_range", range)
    .select("domain_id");
  const rows = check(result, "save the narrative") as unknown[];
  if (rows.length !== 1) throw new ContentError("That narrative could not be saved.");
}

export async function publishLibrary(libraryId: string): Promise<void> {
  const db = await adminDatabase();
  done(
    await db.rpc("publish_narrative_library", { p_library: id(libraryId, "narrative library") }),
    "publish the library",
  );
}

export async function chooseLibrary(libraryId: string): Promise<void> {
  const db = await adminDatabase();
  done(await db.rpc("use_narrative_library", { p_library: id(libraryId, "narrative library") }), "choose the library");
}

export async function deleteLibraryDraft(libraryId: string): Promise<void> {
  const db = await adminDatabase();
  done(
    await db.rpc("delete_narrative_library_draft", { p_library: id(libraryId, "narrative library") }),
    "delete the draft",
  );
}

// ---------------------------------------------------------------- domains

export async function listDomains(): Promise<SectionInfo[]> {
  const db = await adminDatabase();
  return sectionsWithDomains(db);
}

export async function renameDomain(domainId: string, name: string): Promise<void> {
  const db = await adminDatabase();
  const result = await db
    .from("domains")
    .update({ name: cleanDomainName(name) })
    .eq("id", domainId)
    .select("id");
  const rows = check(result, "rename the domain") as unknown[];
  if (rows.length !== 1) throw new ContentError("That domain could not be renamed.");
}
