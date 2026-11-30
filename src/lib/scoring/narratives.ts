// Choosing the narrative that matches a score range.

import type { DomainId, NarrativeLibrary, ScoreRange } from "./types.ts";

export function narrativeFor(library: NarrativeLibrary, domain: DomainId, range: ScoreRange): string {
  const set = library[domain];
  if (!set) throw new Error(`No narratives for domain "${domain}".`);
  if (set.length !== 5) throw new Error(`Domain "${domain}" needs 5 narratives, has ${set.length}.`);
  const text = set[range - 1];
  if (!text || !text.trim()) throw new Error(`Narrative for "${domain}" range ${range} is empty.`);
  return text;
}
