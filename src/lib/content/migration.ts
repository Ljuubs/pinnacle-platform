// Builds the SQL that loads Pinnacle's content (sections, domains, questions,
// narratives) into the database, straight from the files in content/.
// Generating it, rather than typing it, means the database and the files can
// never quietly disagree: a test fails if they do.
//
// Regenerate with: npm run content:migration

import type { Domain, NarrativeLibrary, Question } from "../scoring/types.ts";

export interface QuestionFile {
  source: string;
  questions: Question[];
}

export interface NarrativeFile {
  source: string;
  domains: Domain[];
  narratives: NarrativeLibrary;
}

export const QUESTION_SET = { name: "Summit assessment", version: 1 } as const;
export const NARRATIVE_LIBRARY = { name: "Pinnacle Leadership Frameworks", version: "17.0" } as const;

/** Lower-case, hyphenated id from a name: "Psychological Health" becomes "psychological-health". */
export function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** A SQL text value. Single quotes are doubled, which is the standard SQL escape. */
export function sqlText(value: string): string {
  if (value.includes("\0")) throw new Error("Text cannot contain a null character.");
  return `'${value.replace(/'/g, "''")}'`;
}

function fail(message: string): never {
  throw new Error(`Content check failed: ${message}`);
}

/** Checks the content files are complete and consistent before any SQL is written. */
export function checkContent(questionFile: QuestionFile, narrativeFile: NarrativeFile): void {
  const domains = narrativeFile.domains;
  const domainIds = new Set<string>();
  for (const d of domains) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.id)) fail(`domain id "${d.id}" is not a lower-case hyphenated id.`);
    if (domainIds.has(d.id)) fail(`domain "${d.id}" is listed twice.`);
    if (!d.name.trim()) fail(`domain "${d.id}" has no name.`);
    if (!d.section.trim()) fail(`domain "${d.id}" has no section.`);
    if (typeof d.high_score_is_healthy !== "boolean") fail(`domain "${d.id}" does not say which end is healthy.`);
    domainIds.add(d.id);
  }

  for (const id of domainIds) {
    const texts = narrativeFile.narratives[id];
    if (!texts || texts.length !== 5) fail(`domain "${id}" needs exactly 5 narratives, one per score range.`);
    texts.forEach((t, i) => {
      if (typeof t !== "string" || !t.trim()) fail(`domain "${id}" has a blank narrative for score range ${i + 1}.`);
    });
  }
  for (const id of Object.keys(narrativeFile.narratives)) {
    if (!domainIds.has(id)) fail(`narratives are given for unknown domain "${id}".`);
  }

  const sectionOf = new Map(domains.map((d) => [d.id, d.section]));
  const questionIds = new Set<string>();
  const asked = new Set<string>();
  for (const q of questionFile.questions) {
    if (!/^q[0-9]{2,}$/.test(q.id)) fail(`question id "${q.id}" should look like q01.`);
    if (questionIds.has(q.id)) fail(`question "${q.id}" is listed twice.`);
    questionIds.add(q.id);
    if (!sectionOf.has(q.domain)) fail(`question "${q.id}" belongs to unknown domain "${q.domain}".`);
    if (sectionOf.get(q.domain) !== q.section) {
      fail(`question "${q.id}" says section "${q.section}" but its domain is in "${sectionOf.get(q.domain)}".`);
    }
    if (!q.text.trim()) fail(`question "${q.id}" has no text.`);
    if (typeof q.reverse_scored !== "boolean") fail(`question "${q.id}" has no reverse-scored setting.`);
    asked.add(q.domain);
  }
  for (const id of domainIds) {
    if (!asked.has(id)) fail(`domain "${id}" has no questions.`);
  }
}

/** The complete migration file for this content, ready to save in supabase/migrations/. */
export function buildContentMigration(questionFile: QuestionFile, narrativeFile: NarrativeFile): string {
  checkContent(questionFile, narrativeFile);
  const { domains, narratives } = narrativeFile;

  // Sections in the order their first domain appears.
  const sections: string[] = [];
  for (const d of domains) if (!sections.includes(d.section)) sections.push(d.section);

  const lines: string[] = [];
  lines.push(
    "-- GENERATED FILE. Do not edit by hand.",
    "-- Made by `npm run content:migration` from content/questions-current.json and",
    "-- content/narratives-v17.json. A test checks this file still matches them.",
    "",
    "-- Sections, in report order.",
    "insert into public.sections (id, name, position) values",
    sections.map((s, i) => `  (${sqlText(slug(s))}, ${sqlText(s)}, ${i + 1})`).join(",\n") + ";",
    "",
    "-- Domains, in report order. high_score_is_healthy is false only where a high score is one to watch.",
    "insert into public.domains (id, name, section_id, position, high_score_is_healthy) values",
    domains
      .map((d, i) => `  (${sqlText(d.id)}, ${sqlText(d.name)}, ${sqlText(slug(d.section))}, ${i + 1}, ${d.high_score_is_healthy})`)
      .join(",\n") + ";",
    "",
    `-- Question set: ${QUESTION_SET.name}, version ${QUESTION_SET.version} (not locked; the team is rewriting it).`,
    "insert into public.question_sets (name, version, source) values",
    `  (${sqlText(QUESTION_SET.name)}, ${QUESTION_SET.version}, ${sqlText(questionFile.source)});`,
    "",
    "insert into public.questions (question_set_id, code, domain_id, position, text, reverse_scored)",
    "select s.id, v.code, v.domain_id, v.position, v.text, v.reverse_scored",
    "from public.question_sets s",
    "cross join (values",
    questionFile.questions
      .map((q, i) => `  (${sqlText(q.id)}, ${sqlText(q.domain)}, ${i + 1}, ${sqlText(q.text)}, ${q.reverse_scored})`)
      .join(",\n"),
    ") as v (code, domain_id, position, text, reverse_scored)",
    `where s.name = ${sqlText(QUESTION_SET.name)} and s.version = ${QUESTION_SET.version};`,
    "",
    `-- Narrative library: ${NARRATIVE_LIBRARY.name} v${NARRATIVE_LIBRARY.version}, Appendix 3.`,
    "insert into public.narrative_libraries (name, version, source) values",
    `  (${sqlText(NARRATIVE_LIBRARY.name)}, ${sqlText(NARRATIVE_LIBRARY.version)}, ${sqlText(narrativeFile.source)});`,
    "",
    "insert into public.narratives (library_id, domain_id, score_range, body)",
    "select l.id, v.domain_id, v.score_range, v.body",
    "from public.narrative_libraries l",
    "cross join (values",
    domains
      .flatMap((d) => narratives[d.id].map((body, i) => `  (${sqlText(d.id)}, ${i + 1}, ${sqlText(body)})`))
      .join(",\n"),
    ") as v (domain_id, score_range, body)",
    `where l.name = ${sqlText(NARRATIVE_LIBRARY.name)} and l.version = ${sqlText(NARRATIVE_LIBRARY.version)};`,
    "",
  );
  return lines.join("\n");
}
