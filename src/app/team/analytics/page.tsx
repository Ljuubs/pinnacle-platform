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

const heading = "mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light";
const quiet = "text-sm text-pinnacle-gray-blue";

/** Below this many clients, a group average is close to one person's result. */
const SMALL_GROUP = 5;

const clients = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

/** Pre-program marker (open circle) and post-program marker (violet dot) on a 0 to 100 line. */
function Movement({ pre, post }: { pre: number; post: number }) {
  return (
    <svg viewBox="-3 0 106 10" width="159" height="15" className="mt-1 block" role="img" aria-label={`Pre-program ${pre}, post-program ${post}`}>
      <line x1="0" x2="100" y1="5" y2="5" stroke="var(--pinnacle-gray-blue)" strokeOpacity="0.5" strokeWidth="0.6" />
      <line x1={pre} x2={post} y1="5" y2="5" stroke="var(--pinnacle-light)" strokeWidth="1.2" />
      <circle cx={pre} cy="5" r="2.4" fill="var(--pinnacle-black)" stroke="var(--pinnacle-light)" strokeWidth="0.9" />
      <circle cx={post} cy="5" r="2.4" fill="var(--pinnacle-violet)" stroke="var(--pinnacle-light)" strokeWidth="0.5" />
    </svg>
  );
}

function Legend() {
  return (
    <p className={`mb-6 flex flex-wrap items-center gap-x-5 gap-y-1 ${quiet}`}>
      <span className="flex items-center gap-2">
        <svg viewBox="0 0 10 10" className="h-3 w-3" aria-hidden>
          <circle cx="5" cy="5" r="3.6" fill="var(--pinnacle-black)" stroke="var(--pinnacle-light)" strokeWidth="1.2" />
        </svg>
        Pre-program average
      </span>
      <span className="flex items-center gap-2">
        <svg viewBox="0 0 10 10" className="h-3 w-3" aria-hidden>
          <circle cx="5" cy="5" r="3.6" fill="var(--pinnacle-violet)" stroke="var(--pinnacle-light)" strokeWidth="0.8" />
        </svg>
        Post-program average
      </span>
      <span>Scores 0 to 100</span>
    </p>
  );
}

function DomainName({ d }: { d: DomainSummary }) {
  return (
    <>
      {d.name}
      {!d.highScoreIsHealthy && <span className="block text-xs text-pinnacle-gray-blue">Lower is healthier</span>}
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
        <p className="mt-3 border-l-2 border-pinnacle-violet pl-3 text-sm text-pinnacle-gray-blue">
          With fewer than {SMALL_GROUP} clients, these averages sit close to individual results.
        </p>
      )}
    </div>
  );
}

function Group({ summary, counts, acrossCohorts = false }: { summary: GroupSummary; counts: CohortCounts; acrossCohorts?: boolean }) {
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
                <table className="w-full min-w-[36rem] table-fixed text-left text-sm">
                  <colgroup>
                    <col className="w-[38%]" />
                    <col className="w-[11%]" />
                    <col className="w-[11%]" />
                    <col className="w-[13%]" />
                    <col />
                  </colgroup>
                  <thead className={quiet}>
                    <tr>
                      <th className="py-2 pr-3 font-normal">Domain</th>
                      <th className="py-2 pr-3 text-right font-normal">Pre</th>
                      <th className="py-2 pr-3 text-right font-normal">Post</th>
                      <th className="py-2 pr-3 text-right font-normal">Change</th>
                      <th className="py-2 pl-3 font-normal">Score range moved</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.domains.map((d) => (
                      <tr key={d.id} className="border-t border-pinnacle-gray-blue/20 align-top">
                        <td className="py-3 pr-3">
                          <DomainName d={d} />
                          <Movement pre={d.preAverage} post={d.postAverage} />
                        </td>
                        <td className="py-3 pr-3 text-right tabular-nums">{d.preAverage.toFixed(1)}</td>
                        <td className="py-3 pr-3 text-right tabular-nums">{d.postAverage.toFixed(1)}</td>
                        <td className="py-3 pr-3 text-right tabular-nums">{formatChange(d.change)}</td>
                        <td className="py-3 pl-3 text-pinnacle-gray-blue">
                          {d.rangeUp} up · {d.rangeHeld} same · {d.rangeDown} down
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          <p className={quiet}>
            Each client&rsquo;s domain scores are worked out again from the stored totals of their answers with the current
            formula ({summary.formulaVersion}), then averaged across the group and shown to one decimal place. &ldquo;Score range
            moved&rdquo; counts clients whose post-program score sits in a higher range, the same range, or a lower range
            than their pre-program score.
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
  const select = "rounded border border-pinnacle-gray-blue/50 bg-pinnacle-black px-3 py-2 text-pinnacle-light";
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
        <span className="text-pinnacle-gray-blue">Compare</span>
        <select name="a" defaultValue={pair[0].key} className={select}>
          {options}
        </select>
      </label>
      <label className="flex flex-col gap-2">
        <span className="text-pinnacle-gray-blue">with</span>
        <select name="b" defaultValue={pair[1].key} className={select}>
          {options}
        </select>
      </label>
      <button type="submit" className="rounded bg-pinnacle-violet px-5 py-2 text-white">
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
    if (g.summary.pairs === 0) return <span className="text-pinnacle-gray-blue">–</span>;
    const x = domainOf(g, id);
    return (
      <>
        {formatChange(x.change)}
        <span className="block text-xs text-pinnacle-gray-blue">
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
            <p className={`mb-8 border-l-2 border-pinnacle-violet pl-3 ${quiet}`}>
              {[a, b].filter((g) => g.summary.pairs === 0).map((g) => g.label).join(" and ")} has no client who submitted
              both assessments yet, so its column is empty.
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
                      <tr key={d.id} className="border-t border-pinnacle-gray-blue/20 align-top">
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
          <Link key={o.key} href={o.key === "all" ? "/team/analytics" : `/team/analytics?view=${o.key}`} className="text-pinnacle-gray-blue underline underline-offset-4">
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
      <h1 className="mb-2 text-3xl font-light">Analytics</h1>
      <p className={`mb-8 ${quiet}`}>
        How clients as a group move on each domain from the pre- to the post-program assessment. Group averages only;
        no individual client is shown.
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
              <h2 className="mb-1 text-xl font-light">{cohort.name}</h2>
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
