// Admins only: how clients as a group move on each domain from the pre- to
// the post-program assessment. Group averages only; no client is named.
// Only clients who submitted both assessments of a cohort count.

import Link from "next/link";
import { Suspense } from "react";

import { formatChange, type CohortCounts, type DomainSummary, type GroupSummary } from "@/lib/analytics/aggregate.ts";
import { getAnalytics, type Analytics } from "@/lib/server/analytics.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { longDate } from "../../format.ts";
import { Frame, Loading } from "../../frame.tsx";
import { teamLinks } from "../nav.ts";

export const metadata = { title: "Analytics · Pinnacle" };

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";
const quiet = "text-sm text-muted";

/** Below this many clients, a group average is close to one person's result. */
const SMALL_GROUP = 5;

const clients = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

/**
 * Pre-program marker (open circle) and post-program marker (violet dot) on a
 * 0 to 100 line, with faint marks at the score range edges (20, 40, 60, 80).
 * Drawn with positioned boxes, not a stretched picture, so the dots stay round
 * at any width.
 */
function Movement({ pre, post }: { pre: number; post: number }) {
  const from = Math.min(pre, post);
  const to = Math.max(pre, post);
  const dot = "absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink";
  return (
    <div
      className="relative h-8 w-full"
      role="img"
      aria-label={`Pre-program ${pre.toFixed(1)}, post-program ${post.toFixed(1)}`}
    >
      <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-ink/20" />
      {[0, 20, 40, 60, 80, 100].map((x) => (
        <div key={x} className="absolute top-1/2 h-3 w-px -translate-y-1/2 bg-ink/20" style={{ left: `${x}%` }} />
      ))}
      <div
        className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-pinnacle-violet"
        style={{ left: `${from}%`, width: `${to - from}%` }}
      />
      <div className={`${dot} bg-canvas`} style={{ left: `${pre}%` }} />
      <div className={`${dot} bg-pinnacle-violet`} style={{ left: `${post}%` }} />
    </div>
  );
}

/** The 0 to 100 scale above the chart column. */
function Scale() {
  return (
    <div className="relative h-4 w-full text-xs tabular-nums">
      {[0, 20, 40, 60, 80, 100].map((x) => (
        <span
          key={x}
          className={`absolute ${x === 0 ? "" : x === 100 ? "-translate-x-full" : "-translate-x-1/2"}`}
          style={{ left: `${x}%` }}
        >
          {x}
        </span>
      ))}
    </div>
  );
}

function Legend() {
  return (
    <p className={`mb-6 flex flex-wrap items-center gap-x-5 gap-y-1 ${quiet}`}>
      <span className="flex items-center gap-2">
        <span aria-hidden className="h-4 w-4 rounded-full border-2 border-ink bg-canvas" />
        Pre-program average
      </span>
      <span className="flex items-center gap-2">
        <span aria-hidden className="h-4 w-4 rounded-full border-2 border-ink bg-pinnacle-violet" />
        Post-program average
      </span>
      <span>Scores 0 to 100; the faint marks are the score range edges</span>
    </p>
  );
}

function DomainName({ d }: { d: DomainSummary }) {
  return (
    <>
      {d.name}
      {!d.highScoreIsHealthy && <span className="block text-xs text-muted">Lower is healthier</span>}
    </>
  );
}

function Coverage({ counts }: { counts: CohortCounts }) {
  const preOnly = counts.preSubmitted - counts.matched;
  const postOnly = counts.postSubmitted - counts.matched;
  const left = [
    preOnly && `${clients(preOnly)} with only the pre-program assessment`,
    postOnly && `${clients(postOnly)} with only the post-program assessment`,
  ].filter(Boolean);
  return (
    <div className="mb-8">
      <p className="mb-1">
        Based on {clients(counts.matched)} who submitted both the pre- and post-program assessments.
      </p>
      {left.length > 0 && <p className={quiet}>Left out, so the comparison stays like for like: {left.join("; ")}.</p>}
      {counts.matched > 0 && counts.matched < SMALL_GROUP && (
        <p className="mt-3 notice text-sm text-muted">
          With fewer than {SMALL_GROUP} clients, these averages sit close to individual results.
        </p>
      )}
    </div>
  );
}

function Group({
  summary,
  counts,
  acrossCohorts = false,
}: {
  summary: GroupSummary;
  counts: CohortCounts;
  acrossCohorts?: boolean;
}) {
  return (
    <>
      <Coverage counts={counts} />
      {summary.pairs === 0 ? (
        <p className={quiet}>Averages appear once at least one client has submitted both assessments.</p>
      ) : (
        <>
          <Legend />
          {summary.sections.map((s) => (
            <section key={s.name} className="mb-12">
              <h2 className={heading}>{s.name}</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[44rem] table-fixed text-left">
                  <colgroup>
                    <col className="w-[24%]" />
                    <col />
                    <col className="w-[8%]" />
                    <col className="w-[8%]" />
                    <col className="w-[11%]" />
                  </colgroup>
                  <thead className={quiet}>
                    <tr>
                      <th className="py-2 pr-4 font-normal">Domain</th>
                      <th className="px-3 py-2 font-normal">
                        <Scale />
                      </th>
                      <th className="py-2 pl-3 text-right font-normal">Pre</th>
                      <th className="py-2 pl-3 text-right font-normal">Post</th>
                      <th className="py-2 pl-3 text-right font-normal">Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.domains.map((d) => (
                      <tr key={d.id} className="border-t border-ink/10">
                        <td className="py-4 pr-4 align-middle">
                          <DomainName d={d} />
                        </td>
                        <td className="px-3 py-4 align-middle">
                          <Movement pre={d.preAverage} post={d.postAverage} />
                        </td>
                        <td className="py-4 pl-3 text-right align-middle tabular-nums text-muted">
                          {d.preAverage.toFixed(1)}
                        </td>
                        <td className="py-4 pl-3 text-right align-middle tabular-nums">{d.postAverage.toFixed(1)}</td>
                        <td className="py-4 pl-3 text-right align-middle text-lg tabular-nums">
                          {formatChange(d.change)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          <p className={quiet}>
            Each client&rsquo;s domain scores are worked out again from the stored totals of their answers with the
            current formula ({summary.formulaVersion}), then averaged across the group and shown to one decimal place.
            {acrossCohorts && " A client who took part in two cohorts counts once for each."}
          </p>
        </>
      )}
    </>
  );
}

/** A group that can be compared: all cohorts together, or one cohort. */
interface Choice {
  key: string;
  label: string;
  summary: GroupSummary;
}

function groupsOf(data: Analytics): Choice[] {
  return [
    { key: "all", label: "All cohorts", summary: data.all },
    ...data.cohorts.map((c) => ({ key: c.id, label: c.name, summary: c.summary })),
  ];
}

/** Which two groups to compare: as chosen, else all cohorts against the newest cohort with results. */
function chosenPair(groups: Choice[], a: string | undefined, b: string | undefined): [Choice, Choice] {
  const find = (key: string | undefined) => groups.find((g) => g.key === key);
  const cohorts = groups.slice(1);
  const fallback = cohorts.find((g) => g.summary.pairs > 0) ?? cohorts[0] ?? groups[0];
  return [find(a) ?? groups[0], find(b) ?? fallback];
}

function ComparePicker({ groups, pair }: { groups: Choice[]; pair: [Choice, Choice] }) {
  const select = "field";
  const options = groups.map((g) => (
    <option key={g.key} value={g.key}>
      {g.label}
      {g.summary.pairs === 0 ? " (no results yet)" : ""}
    </option>
  ));
  return (
    <form action="/team/analytics" method="get" className="mb-8 flex flex-wrap items-end gap-4 text-sm">
      <input type="hidden" name="view" value="compare" />
      <label className="flex flex-col gap-2">
        <span className="text-muted">Compare</span>
        <select name="a" defaultValue={pair[0].key} className={select}>
          {options}
        </select>
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-muted">with</span>
        <select name="b" defaultValue={pair[1].key} className={select}>
          {options}
        </select>
      </label>
      <button type="submit" className="button">
        Show comparison
      </button>
    </form>
  );
}

function Compare({ groups, pair }: { groups: Choice[]; pair: [Choice, Choice] }) {
  const [a, b] = pair;
  const sections = a.summary.sections;
  const domainOf = (g: Choice, id: string) => g.summary.sections.flatMap((s) => s.domains).find((d) => d.id === id)!;
  const cell = (g: Choice, id: string) => {
    if (g.summary.pairs === 0) return <span className="text-muted">–</span>;
    const x = domainOf(g, id);
    return (
      <>
        {formatChange(x.change)}
        <span className="block text-xs text-muted">
          {x.preAverage.toFixed(1)} to {x.postAverage.toFixed(1)}
        </span>
      </>
    );
  };
  return (
    <>
      <ComparePicker groups={groups} pair={pair} />
      {a.key === b.key ? (
        <p className={quiet}>Choose two different groups to compare.</p>
      ) : (
        <>
          <p className={`mb-8 ${quiet}`}>
            Change in the average score from pre- to post-program, with the two averages beneath. Only clients who
            submitted both assessments of their cohort count.
            {(a.key === "all" || b.key === "all") && " All cohorts includes the cohort it is compared with."}
          </p>
          {[a, b].some((g) => g.summary.pairs === 0) && (
            <p className={`mb-8 notice ${quiet}`}>
              {[a, b]
                .filter((g) => g.summary.pairs === 0)
                .map((g) => g.label)
                .join(" and ")}{" "}
              has no client who submitted both assessments yet, so its column is empty.
            </p>
          )}
          {sections.map((s) => (
            <section key={s.name} className="mb-12">
              <h2 className={heading}>{s.name}</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] table-fixed text-left text-sm">
                  <colgroup>
                    <col className="w-[40%]" />
                    <col />
                    <col />
                  </colgroup>
                  <thead className={quiet}>
                    <tr>
                      <th className="py-2 pr-3 font-normal">Domain</th>
                      {[a, b].map((g) => (
                        <th key={g.key} className="py-2 pr-3 text-right font-normal">
                          {g.label}
                          <span className="block text-xs">{clients(g.summary.pairs)}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {s.domains.map((d) => (
                      <tr key={d.id} className="border-t border-ink/10 align-top">
                        <td className="py-3 pr-3">
                          <DomainName d={d} />
                        </td>
                        {[a, b].map((g) => (
                          <td key={g.key} className="py-3 pr-3 text-right tabular-nums">
                            {cell(g, d.id)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}

function Views({ data, view }: { data: Analytics; view: string }) {
  const options = [
    { key: "all", label: "All cohorts" },
    ...data.cohorts.map((c) => ({ key: c.id, label: c.name })),
    { key: "compare", label: "Compare cohorts" },
  ];
  return (
    <nav className="mb-10 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Choose a view">
      {options.map((o) =>
        o.key === view ? (
          <span key={o.key} aria-current="page" className="border-b border-pinnacle-violet pb-0.5">
            {o.label}
          </span>
        ) : (
          <Link
            key={o.key}
            href={o.key === "all" ? "/team/analytics" : `/team/analytics?view=${o.key}`}
            className="text-muted link"
          >
            {o.label}
          </Link>
        ),
      )}
    </nav>
  );
}

type Params = Promise<{ view?: string | string[]; a?: string | string[]; b?: string | string[] }>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function AnalyticsHome({ searchParams }: { searchParams: Params }) {
  const session = await requireAdmin();
  const [data, params] = await Promise.all([getAnalytics(), searchParams]);
  const requested = one(params.view) ?? "all";
  const cohort = data.cohorts.find((c) => c.id === requested);
  const view = cohort || requested === "compare" ? requested : "all";

  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)} wide>
      <p className="eyebrow mb-4">Summit</p>
      <h1 className="mb-2 heading-1">Analytics</h1>
      <p className={`mb-8 ${quiet}`}>
        How clients as a group move on each domain from the pre- to the post-program assessment. Group averages only; no
        individual client is shown.
      </p>
      {data.cohorts.length === 0 ? (
        <p className={quiet}>No cohort has started a campaign yet.</p>
      ) : (
        <>
          <Views data={data} view={view} />
          {view === "compare" ? (
            <Compare groups={groupsOf(data)} pair={chosenPair(groupsOf(data), one(params.a), one(params.b))} />
          ) : cohort ? (
            <>
              <h2 className="mb-1 heading-3">{cohort.name}</h2>
              <p className={`mb-6 ${quiet}`}>From {longDate(cohort.startsOn)}</p>
              <Group summary={cohort.summary} counts={cohort.counts} />
            </>
          ) : (
            <Group summary={data.all} counts={data.totals} acrossCohorts />
          )}
        </>
      )}
    </Frame>
  );
}

export default function AnalyticsPage({ searchParams }: PageProps<"/team/analytics">) {
  return (
    <Suspense fallback={<Loading />}>
      <AnalyticsHome searchParams={searchParams} />
    </Suspense>
  );
}
