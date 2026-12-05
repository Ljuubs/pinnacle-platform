// Aggregate analytics for Admins. Server only.
//
// Reads as the signed-in Admin, so the database's access rules apply as
// everywhere else. The pages show group averages only; the averaging itself
// is the tested pure code in src/lib/analytics/aggregate.ts.

import "server-only";

import {
  matchPairs,
  summarise,
  type CampaignRow,
  type CohortCounts,
  type GroupSummary,
  type RawDomainScore,
  type SubmittedAssessmentRow,
} from "../analytics/aggregate.ts";
import type { Domain } from "../scoring/index.ts";
import { requireAdmin } from "./session.ts";
import { userDatabase } from "./supabase.ts";

import type { SupabaseClient } from "@supabase/supabase-js";

function check<T>(result: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (result.error) throw new Error(`Could not ${what}: ${result.error.message}`);
  return (result.data ?? []) as NonNullable<T>;
}

/**
 * Reads every row of a query, a page at a time. Supabase returns at most
 * 1,000 rows per request, and every submitted assessment has 17 scores, so
 * one request would stop short once there are about 60 assessments.
 */
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  what: string,
): Promise<T[]> {
  const size = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const batch = check(await page(from, from + size - 1), what) as T[];
    rows.push(...batch);
    if (batch.length < size) return rows;
  }
}

/** The domains in report order (by section, then position), in the scoring engine's shape. */
async function domainsInOrder(db: SupabaseClient): Promise<Domain[]> {
  const [sections, domains] = await Promise.all([
    db.from("sections").select("id, name, position"),
    db.from("domains").select("id, name, section_id, position, high_score_is_healthy"),
  ]);
  const sectionRows = check(sections, "load the sections") as { id: string; name: string; position: number }[];
  const section = new Map(sectionRows.map((s) => [s.id, s]));
  return (
    check(domains, "load the domains") as {
      id: string;
      name: string;
      section_id: string;
      position: number;
      high_score_is_healthy: boolean;
    }[]
  )
    .sort(
      (a, b) => section.get(a.section_id)!.position - section.get(b.section_id)!.position || a.position - b.position,
    )
    .map((d) => ({
      id: d.id,
      name: d.name,
      section: section.get(d.section_id)!.name,
      high_score_is_healthy: d.high_score_is_healthy,
    }));
}

export interface CohortAnalytics {
  id: string;
  name: string;
  startsOn: string;
  counts: CohortCounts;
  summary: GroupSummary;
}

export interface Analytics {
  /** Every matched pair in every cohort. */
  all: GroupSummary;
  totals: CohortCounts;
  /** Cohorts that have at least one campaign, newest first. */
  cohorts: CohortAnalytics[];
}

/** Group averages for all cohorts together and for each cohort (Admins only). */
export async function getAnalytics(): Promise<Analytics> {
  await requireAdmin();
  const db = await userDatabase();

  const [domains, cohortRows, campaignRows, submitted] = await Promise.all([
    domainsInOrder(db),
    db.from("cohorts").select("id, name, starts_on"),
    db.from("campaigns").select("id, cohort_id, kind"),
    allRows<SubmittedAssessmentRow>(
      (from, to) =>
        db
          .from("assignments")
          .select("id, campaign_id, subject_client_id, respondent_client_id")
          .not("campaign_id", "is", null)
          .not("completed_at", "is", null)
          .order("id")
          .range(from, to),
      "load the submitted assessments",
    ),
  ]);
  const campaigns = check(campaignRows, "load the campaigns") as CampaignRow[];
  const { pairs, counts } = matchPairs(campaigns, submitted);

  // The raw facts of every stored score: the sum of the answers (after any
  // reverse scoring) and how many answers there were. The same for every
  // formula version, so one row per assessment and domain is kept.
  const needed = new Set(pairs.flatMap((p) => [p.preAssessmentId, p.postAssessmentId]));
  const scoreRows = await allRows<{
    assignment_id: string;
    domain_id: string;
    raw_sum: number;
    question_count: number;
    formula_version: string;
  }>(
    (from, to) =>
      db
        .from("domain_scores")
        .select("assignment_id, domain_id, raw_sum, question_count, formula_version")
        .order("assignment_id")
        .order("domain_id")
        .order("formula_version")
        .range(from, to),
    "load the scores",
  );
  const scores = new Map<string, Map<string, RawDomainScore>>();
  for (const row of scoreRows) {
    if (!needed.has(row.assignment_id)) continue;
    if (!scores.has(row.assignment_id)) scores.set(row.assignment_id, new Map());
    const byDomain = scores.get(row.assignment_id)!;
    const seen = byDomain.get(row.domain_id);
    if (seen && (seen.rawSum !== row.raw_sum || seen.questionCount !== row.question_count)) {
      throw new Error("Two stored scores for one domain disagree about its answers.");
    }
    byDomain.set(row.domain_id, { domainId: row.domain_id, rawSum: row.raw_sum, questionCount: row.question_count });
  }
  const scored = (id: string) => [...(scores.get(id)?.values() ?? [])];
  const scoredPairs = pairs.map((p) => ({
    cohortId: p.cohortId,
    pre: scored(p.preAssessmentId),
    post: scored(p.postAssessmentId),
  }));

  const withCampaign = new Set(campaigns.map((c) => c.cohort_id));
  const cohorts = (check(cohortRows, "load the cohorts") as { id: string; name: string; starts_on: string }[])
    .filter((c) => withCampaign.has(c.id))
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on) || a.name.localeCompare(b.name))
    .map((c) => ({
      id: c.id,
      name: c.name,
      startsOn: c.starts_on,
      counts: counts.get(c.id)!,
      summary: summarise(
        domains,
        scoredPairs.filter((p) => p.cohortId === c.id),
      ),
    }));

  const totals = [...counts.values()].reduce(
    (t, c) => ({
      preSubmitted: t.preSubmitted + c.preSubmitted,
      postSubmitted: t.postSubmitted + c.postSubmitted,
      matched: t.matched + c.matched,
    }),
    { preSubmitted: 0, postSubmitted: 0, matched: 0 },
  );
  return { all: summarise(domains, scoredPairs), totals, cohorts };
}
