// Checks and labels for the builders (build step 8). Pure functions, tested
// in builder.test.ts. The database checks the same limits again; these give
// a plain message beside the form instead of a database error.

import { RANGE_UPPER_LIMITS, type ScoreRange } from "../scoring/index.ts";

export class ContentError extends Error {
  name = "ContentError";
}

export const LIMITS = { question: 400, narrative: 4000, domainName: 40, versionLabel: 20 } as const;

/** Trims, joins line breaks into spaces (a statement is one line), and checks length. */
export function cleanQuestion(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) throw new ContentError("A question needs some wording.");
  if (clean.length > LIMITS.question) throw new ContentError(`A question can be at most ${LIMITS.question} characters (this one is ${clean.length}).`);
  return clean;
}

/** Trims and joins lines: each narrative is one paragraph in the report, as in the Frameworks doc. */
export function cleanNarrative(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) throw new ContentError("A narrative cannot be blank: every score range needs its text.");
  if (clean.length > LIMITS.narrative) throw new ContentError(`A narrative can be at most ${LIMITS.narrative} characters (this one is ${clean.length}).`);
  return clean;
}

export function cleanDomainName(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) throw new ContentError("A domain needs a name.");
  if (clean.length > LIMITS.domainName) throw new ContentError(`A domain name can be at most ${LIMITS.domainName} characters, to fit the report's chart labels.`);
  return clean;
}

/** A library version label such as 17.1 or 18.0 draft. */
export function cleanVersionLabel(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!/^[0-9A-Za-z][0-9A-Za-z. -]*$/.test(clean) || clean.length > LIMITS.versionLabel) {
    throw new ContentError(`A version label is up to ${LIMITS.versionLabel} letters, numbers, dots or spaces, such as 17.1.`);
  }
  return clean;
}

/** Suggests the next version label: 17.0 → 17.1, 17.9 → 17.10; anything else gets " (new)". */
export function nextVersionLabel(existing: string[], from: string): string {
  const m = /^(\d+)\.(\d+)$/.exec(from);
  if (m) {
    for (let minor = Number(m[2]) + 1; ; minor++) {
      const label = `${m[1]}.${minor}`;
      if (!existing.includes(label)) return label;
    }
  }
  return `${from} (new)`.slice(0, LIMITS.versionLabel);
}

/** "20 or less", "Above 20 up to 40" ... "Above 80", for score range 1 to 5. */
export function rangeLabel(range: ScoreRange): string {
  const limits = [0, ...RANGE_UPPER_LIMITS, 100];
  if (range === 1) return `${limits[1]} or less`;
  if (range === 5) return `Above ${limits[4]}`;
  return `Above ${limits[range - 1]} up to ${limits[range]}`;
}

/** Turns a database refusal into the plain sentence it carries, for the messages our own rules raise. */
export function databaseMessage(message: string): string | null {
  const known = [/cannot be used yet/, /already exists/, /version label/, /is locked/, /is published/, /needs a narrative for every/, /duplicate key value.*domains_name_key/];
  if (!known.some((k) => k.test(message))) return null;
  if (/domains_name_key/.test(message)) return "Another domain already has that name.";
  return message;
}
