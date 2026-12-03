// The wording of every email: the original wording in the code, or what an
// Admin has saved instead (table email_wording). Server only.

import "server-only";

import { checkWording, DEFAULT_WORDING, WORDING_KINDS, type Wording, type WordingKind } from "../email/templates.ts";
import { requireAdmin } from "./session.ts";
import { userDatabase } from "./supabase.ts";

import type { SupabaseClient } from "@supabase/supabase-js";

export interface CurrentWording extends Wording {
  /** Set when an Admin has changed the original wording. */
  edited: { by: string | null; at: string } | null;
}

export class WordingError extends Error {
  name = "WordingError";
}

interface Row {
  kind: WordingKind;
  subject: string;
  body: string;
  button: string;
  note: string;
  sign_off: string;
  updated_by_name: string | null;
  updated_at: string;
}

/** The wording of every email. Never throws: if the saved wording cannot be read, the original wording is used (and the problem logged), so emails still go out. */
export async function loadWording(db?: SupabaseClient): Promise<Record<WordingKind, CurrentWording>> {
  const all = Object.fromEntries(WORDING_KINDS.map((k) => [k, { ...DEFAULT_WORDING[k], edited: null }])) as Record<
    WordingKind,
    CurrentWording
  >;
  try {
    const connection = db ?? (await userDatabase());
    const rows = await connection
      .from("email_wording")
      .select("kind, subject, body, button, note, sign_off, updated_by_name, updated_at");
    if (rows.error) throw new Error(rows.error.message);
    for (const r of (rows.data ?? []) as Row[]) {
      if (!(r.kind in all)) continue;
      all[r.kind] = {
        subject: r.subject,
        body: r.body,
        button: r.button,
        note: r.note,
        signOff: r.sign_off,
        edited: { by: r.updated_by_name, at: r.updated_at },
      };
    }
  } catch (error) {
    console.error(
      `Could not read the saved email wording; using the original: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return all;
}

const isKind = (kind: string): kind is WordingKind => (WORDING_KINDS as string[]).includes(kind);

/** Admins: saves new wording for one email, after checking it. */
export async function saveWording(kind: string, wording: Wording): Promise<void> {
  await requireAdmin();
  if (!isKind(kind)) throw new WordingError("There is no such email.");
  const clean: Wording = {
    subject: wording.subject.trim(),
    body: wording.body.replace(/\r\n/g, "\n").trim(),
    button: wording.button.trim(),
    note: wording.note.replace(/\r\n/g, "\n").trim(),
    signOff: wording.signOff.replace(/\r\n/g, "\n").trim(),
  };
  const problems = checkWording(kind, clean);
  if (problems.length) throw new WordingError(problems.join(" "));
  const db = await userDatabase();
  const saved = await db.from("email_wording").upsert({
    kind,
    subject: clean.subject,
    body: clean.body,
    button: clean.button,
    note: clean.note,
    sign_off: clean.signOff,
  });
  if (saved.error) throw new WordingError(`The wording could not be saved: ${saved.error.message}`);
}

/** Admins: goes back to the original wording for one email. */
export async function restoreWording(kind: string): Promise<void> {
  await requireAdmin();
  if (!isKind(kind)) throw new WordingError("There is no such email.");
  const db = await userDatabase();
  const done = await db.from("email_wording").delete().eq("kind", kind);
  if (done.error) throw new WordingError(`The original wording could not be restored: ${done.error.message}`);
}
