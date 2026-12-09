// What the Analytics page shows, given the figures: kept apart from the page
// itself (which signs in and fetches) so it can be drawn with invented
// figures while it is designed.
//
// Redesigned 8 Dec 2026 (Mike): one list to choose a group, All cohorts by
// default, with "+ Compare with" for a second; a few strong figures at the
// top; no explanatory grey text.

import { formatChange, type DomainSummary, type GroupSummary } from "@/lib/analytics/aggregate.ts";
import type { Analytics } from "@/lib/server/analytics.ts";

import { GroupPicker } from "./group-picker.tsx";

/** Below this many clients, a group average is close to one person's result. */
const SMALL_GROUP = 5;

/** A group that can be shown: all cohorts together, or one cohort. */
export interface Group {
  key: string;
  label: string;
  summary: GroupSummary;
}

export function groupsOf(data: Analytics): Group[] {
  return [
    { key: "all", label: "All cohorts", summary: data.all },
    ...data.cohorts.map((c) => ({ key: c.id, label: c.name, summary: c.summary })),
  ];
}

const domainsOf = (g: Group) => g.summary.sections.flatMap((s) => s.domains);

// ---------------------------------------------------------------- the figures

/** The headline figures for one group: clients, domains up, largest rise. */
function figures(g: Group) {
  const domains = domainsOf(g);
  const up = domains.filter((d) => d.change > 0).length;
  const largest = domains.reduce<DomainSummary | null>((best, d) => (!best || d.change > best.change ? d : best), null);
  return { clients: g.summary.pairs, up, total: domains.length, largest };
}

function Stat({ label, value, note }: { label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="stat">
      <p className="eyebrow mb-3">{label}</p>
      <p className="stat-value">{value}</p>
      {note && <div className="mt-3">{note}</div>}
    </div>
  );
}

function Figures({ g, title }: { g: Group; title?: boolean }) {
  const f = figures(g);
  const empty = g.summary.pairs === 0;
  return (
    <section className="client-panel bg-panel" aria-label={`${g.label}: headline figures`}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-ink/10 px-6 py-4 sm:px-7">
          <h2 className="heading-3">{g.label}</h2>
          {empty && <span className="status-label status-not-sent">No results yet</span>}
        </header>
      )}
      <div className="stats">
        <Stat
          label="Clients"
          value={f.clients}
          note={
            f.clients > 0 && f.clients < SMALL_GROUP ? <span className="tag">Small group</span> : undefined
          }
        />
        <Stat
          label="Domains up"
          value={
            empty ? (
              "–"
            ) : (
              <>
                {f.up}
                <span className="stat-of"> of {f.total}</span>
              </>
            )
          }
        />
        <Stat
          label="Largest rise"
          value={empty || !f.largest || f.largest.change <= 0 ? "–" : formatChange(f.largest.change)}
          note={
            !empty && f.largest && f.largest.change > 0 ? <span className="tag">{f.largest.name}</span> : undefined
          }
        />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- one group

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
      <div className={`${dot} bg-panel`} style={{ left: `${pre}%` }} />
      <div className={`${dot} bg-pinnacle-violet`} style={{ left: `${post}%` }} />
    </div>
  );
}

/** The 0 to 100 scale above the chart column. */
function Scale() {
  return (
    <div className="relative h-4 w-full text-xs tabular-nums" aria-hidden>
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
    <div className="flex flex-wrap items-center gap-2">
      <span className="tag">
        <span aria-hidden className="h-3 w-3 rounded-full border-2 border-ink bg-panel" />
        Pre-program
      </span>
      <span className="tag">
        <span aria-hidden className="h-3 w-3 rounded-full border-2 border-ink bg-pinnacle-violet" />
        Post-program
      </span>
    </div>
  );
}

function DomainName({ d }: { d: DomainSummary }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      {d.name}
      {!d.highScoreIsHealthy && <span className="tag tag-small">Lower is healthier</span>}
    </span>
  );
}

function SectionPanel({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="client-panel bg-panel">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 px-6 py-5 sm:px-7">
        <h2 className="heading-3">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

function Single({ g }: { g: Group }) {
  const { summary } = g;
  return (
    <div className="flex flex-col gap-6">
      <Figures g={g} />
      {summary.pairs === 0 && (
        <section className="client-panel bg-panel px-6 py-6 sm:px-7">
          <h2 className="heading-3 mb-3">No matched results yet</h2>
          <p className="max-w-2xl">
            Analytics compares each client’s pre-program and post-program scores, so a client counts once both of their
            assessments are submitted. The figures fill in as post-program assessments come back.
          </p>
        </section>
      )}
      {summary.pairs > 0 &&
        summary.sections.map((s, i) => (
          <SectionPanel key={s.name} title={s.name} aside={i === 0 ? <Legend /> : undefined}>
            <div role="table" aria-label={s.name} className="movement-table">
              <div role="row" className="movement-row movement-head">
                <span role="columnheader">Domain</span>
                <span role="columnheader" className="movement-chart">
                  <span className="sr-only">Movement</span>
                  <Scale />
                </span>
                <span role="columnheader" className="movement-num">Pre</span>
                <span role="columnheader" className="movement-num">Post</span>
                <span role="columnheader" className="movement-num">Change</span>
              </div>
              {s.domains.map((d) => (
                <div role="row" key={d.id} className="movement-row">
                  <span role="cell" className="movement-name">
                    <DomainName d={d} />
                  </span>
                  <span role="cell" className="movement-chart">
                    <Movement pre={d.preAverage} post={d.postAverage} />
                  </span>
                  <span role="cell" className="movement-num movement-pre">
                    {d.preAverage.toFixed(1)}
                  </span>
                  <span role="cell" className="movement-num movement-post">
                    {d.postAverage.toFixed(1)}
                  </span>
                  <span role="cell" className="movement-num movement-change">
                    {formatChange(d.change)}
                  </span>
                </div>
              ))}
            </div>
          </SectionPanel>
        ))}
    </div>
  );
}

// ---------------------------------------------------------------- two groups

function Compare({ a, b }: { a: Group; b: Group }) {
  const pair = [a, b];
  const domainOf = (g: Group, id: string) => domainsOf(g).find((d) => d.id === id);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {pair.map((g) => (
          <Figures key={g.key} g={g} title />
        ))}
      </div>
      {a.summary.sections.map((s) => (
        <SectionPanel key={s.name} title={s.name}>
          <PhoneCompare a={a} b={b} domains={s.domains} />
          <div className="compare-wide overflow-x-auto">
            <table className="compare-table">
              <colgroup>
                <col className="compare-name" />
                {pair.map((g) => (
                  <col key={g.key} span={3} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <th rowSpan={2} className="compare-domain-head">
                    Domain
                  </th>
                  {pair.map((g, i) => (
                    <th key={g.key} colSpan={3} className={`compare-group ${i ? "compare-split" : ""}`}>
                      {g.label}
                    </th>
                  ))}
                </tr>
                <tr className="compare-sub">
                  {pair.map((g, i) => (
                    <PrePostChangeHeads key={g.key} split={i > 0} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.domains.map((d) => (
                  <tr key={d.id}>
                    <th scope="row" className="compare-domain">
                      <DomainName d={d} />
                    </th>
                    {pair.map((g, i) => {
                      const x = g.summary.pairs > 0 ? domainOf(g, d.id) : undefined;
                      return (
                        <PrePostChangeCells
                          key={g.key}
                          split={i > 0}
                          pre={x?.preAverage}
                          post={x?.postAverage}
                          change={x?.change}
                        />
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionPanel>
      ))}
    </div>
  );
}

/** On a phone, two groups side by side: the change only, under each name. */
function PhoneCompare({ a, b, domains }: { a: Group; b: Group; domains: DomainSummary[] }) {
  const change = (g: Group, id: string) => {
    const x = g.summary.pairs > 0 ? domainsOf(g).find((d) => d.id === id) : undefined;
    return x ? formatChange(x.change) : <span className="text-muted">–</span>;
  };
  return (
    <table className="compare-phone">
      <thead>
        <tr>
          <th className="compare-domain-head">Domain</th>
          <th>{a.label}</th>
          <th>{b.label}</th>
        </tr>
      </thead>
      <tbody>
        {domains.map((d) => (
          <tr key={d.id}>
            <th scope="row" className="compare-domain">
              <DomainName d={d} />
            </th>
            <td>{change(a, d.id)}</td>
            <td>{change(b, d.id)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PrePostChangeHeads({ split }: { split: boolean }) {
  return (
    <>
      <th className={`compare-pre ${split ? "compare-split" : ""}`}>Pre</th>
      <th className="compare-post">Post</th>
      <th className="compare-change">Change</th>
    </>
  );
}

function PrePostChangeCells({
  split,
  pre,
  post,
  change,
}: {
  split: boolean;
  pre?: number;
  post?: number;
  change?: number;
}) {
  const none = <span className="text-muted">–</span>;
  return (
    <>
      <td className={`compare-pre ${split ? "compare-split" : ""}`}>{pre === undefined ? none : pre.toFixed(1)}</td>
      <td className="compare-post">{post === undefined ? none : post.toFixed(1)}</td>
      <td className="compare-change">{change === undefined ? none : formatChange(change)}</td>
    </>
  );
}

// ---------------------------------------------------------------- the page

export function AnalyticsView({ data, a, b }: { data: Analytics; a?: string; b?: string }) {
  const groups = groupsOf(data);
  const first = groups.find((g) => g.key === a) ?? groups[0];
  const second = groups.find((g) => g.key === b && g.key !== first.key);

  return (
    <>
      <header className="mb-10 flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="eyebrow mb-4">Summit</p>
          <h1 className="heading-1">Analytics</h1>
        </div>
        {data.cohorts.length > 0 && (
          <GroupPicker groups={groups.map(({ key, label }) => ({ key, label }))} a={first.key} b={second?.key} />
        )}
      </header>
      {data.cohorts.length === 0 ? (
        <p className="text-muted">No cohort has started a campaign yet.</p>
      ) : second ? (
        <Compare a={first} b={second} />
      ) : (
        <Single g={first} />
      )}
    </>
  );
}
