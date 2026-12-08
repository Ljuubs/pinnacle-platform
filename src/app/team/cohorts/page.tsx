// The Cohorts page (redesigned with Mike, 8 Dec 2026): a row of counts that
// need the team's attention, then each cohort as a card, ordered by where it
// is in its programme (under way, upcoming, finished). A card shows the
// dates as calendar leaves, how far through the programme it is, who is in
// it, and how each assessment is going, and opens the cohort.

import Link from "next/link";
import { Suspense } from "react";

import { PHASE_ORDER, phaseOf, type Phase, type PhaseName } from "@/lib/campaigns/phase.ts";
import { listCohorts, type CohortCampaignSummary, type CohortSummary } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel } from "../../format.ts";
import { Frame, Loading } from "../../frame.tsx";
import { newCohort } from "../actions.ts";
import { field, ResultForm } from "../forms.tsx";
import { DialogButton } from "../dialog-button.tsx";
import { teamLinks } from "../nav.ts";

import { Arrow, clientCount, DateSpan, Faces, PhaseTag, Ring, Timeline } from "./parts.tsx";

export const metadata = { title: "Cohorts · Pinnacle" };

/** One assessment on a cohort's card: a ring and two short lines. */
function CampaignMini({ kind, k, members }: { kind: "pre" | "post"; k: CohortCampaignSummary | undefined; members: number }) {
  if (!k) {
    return (
      <div className="flex items-center gap-4">
        <Ring done={0} total={0} size={56} empty />
        <div className="min-w-0">
          <p className="text-sm">{kindLabel(kind)}</p>
          <span className="status-label status-not-sent mt-1.5">Not set up</span>
        </div>
      </div>
    );
  }
  const of = Math.max(members, k.tally.sent);
  return (
    <div className="flex items-center gap-4">
      <Ring done={k.tally.submitted} total={of} size={56} />
      <div className="min-w-0">
        <p className="text-sm">{kindLabel(kind)}</p>
        <p className="mt-0.5 text-sm text-muted whitespace-nowrap">
          {k.tally.submitted} of {of} completed
        </p>
        <p className="text-sm text-muted whitespace-nowrap">
          {k.released} {k.released === 1 ? "report" : "reports"} released
        </p>
      </div>
    </div>
  );
}

function CohortCard({ c, phase, isAdmin }: { c: CohortSummary; phase: Phase; isAdmin: boolean }) {
  const pre = c.campaigns.find((k) => k.kind === "pre");
  const post = c.campaigns.find((k) => k.kind === "post");
  const toRelease = c.campaigns.reduce((n, k) => n + k.toRelease, 0);
  const overdue = c.campaigns.reduce((n, k) => n + k.overdue, 0);
  return (
    <Link href={`/team/cohorts/${c.id}`} className="client-card cohort-card group flex flex-col bg-panel">
      <div className="px-6 pt-6 sm:px-7 sm:pt-7">
        <div className="mb-3 flex items-center justify-between gap-4">
          <PhaseTag phase={phase} />
          <span className="cohort-card-open" aria-hidden>
            <Arrow />
          </span>
        </div>
        <h2 className="heading-2 mb-6">{c.name}</h2>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
          <DateSpan startsOn={c.startsOn} endsOn={c.endsOn} />
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <Faces names={c.memberNames} total={c.members} />
            <p className="text-sm whitespace-nowrap">{isAdmin ? clientCount(c.members) : `${clientCount(c.members)} of yours`}</p>
          </div>
        </div>
        <div className="mt-6">
          <Timeline phase={phase} />
        </div>
      </div>

      <div className="mt-6 grid gap-5 border-t border-ink/10 px-6 py-5 sm:grid-cols-2 sm:px-7">
        <CampaignMini kind="pre" k={pre} members={c.members} />
        <CampaignMini kind="post" k={post} members={c.members} />
      </div>

      <div className="mt-auto flex min-h-[3.75rem] flex-wrap items-center gap-2 border-t border-ink/10 px-6 py-3.5 sm:px-7">
        {toRelease > 0 && (
          <span className="status-label status-sent">
            {toRelease} {toRelease === 1 ? "report" : "reports"} to release
          </span>
        )}
        {overdue > 0 && <span className="status-label status-overdue">{overdue} past due date</span>}
        {toRelease === 0 && overdue === 0 && <span className="text-sm text-muted">Nothing waiting</span>}
        <span className="ml-auto inline-flex items-center gap-2 text-sm font-medium">
          Open cohort
          <Arrow />
        </span>
      </div>
    </Link>
  );
}

/** The counts at the top of the page: what is running, and what is waiting on the team. */
function Counts({ cohorts, phases }: { cohorts: CohortSummary[]; phases: Map<string, Phase> }) {
  const count = (p: PhaseName) => cohorts.filter((c) => phases.get(c.id)!.phase === p).length;
  const toRelease = cohorts.reduce((n, c) => n + c.campaigns.reduce((m, k) => m + k.toRelease, 0), 0);
  const overdue = cohorts.reduce((n, c) => n + c.campaigns.reduce((m, k) => m + k.overdue, 0), 0);
  const tiles: { label: string; value: number; alert?: boolean }[] = [
    { label: "Under way", value: count("under-way") },
    { label: "Upcoming", value: count("upcoming") },
    { label: "Reports to release", value: toRelease, alert: toRelease > 0 },
    { label: "Past due date", value: overdue, alert: overdue > 0 },
  ];
  return (
    <dl className="mb-10 grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-5">
      {tiles.map((t) => (
        <div key={t.label} className={`client-panel count-tile bg-panel ${t.alert ? "count-tile-alert" : ""}`}>
          <dt className="text-sm text-muted">{t.label}</dt>
          <dd className="font-display text-4xl leading-none">{t.value}</dd>
        </div>
      ))}
    </dl>
  );
}

async function Cohorts({ isAdmin, show }: { isAdmin: boolean; show: "active" | "past" }) {
  const cohorts = await listCohorts();
  if (cohorts.length === 0) {
    return (
      <div className="border border-dashed border-ink/25 p-10 text-muted">
        {isAdmin ? "No cohorts yet." : "None of your clients is in a cohort yet."}
      </div>
    );
  }
  const phases = new Map(cohorts.map((c) => [c.id, phaseOf(c.startsOn, c.endsOn)]));
  // Active (under way, then upcoming soonest first) or past (most recent
  // first), chosen in a small menu under the counts (Mike, 8 Dec 2026).
  const rank = (c: CohortSummary) => PHASE_ORDER.indexOf(phases.get(c.id)!.phase);
  const sorted = [...cohorts].sort(
    (x, y) =>
      rank(x) - rank(y) ||
      (phases.get(x.id)!.phase === "upcoming" ? x.startsOn.localeCompare(y.startsOn) : y.startsOn.localeCompare(x.startsOn)),
  );
  const active = sorted.filter((c) => phases.get(c.id)!.phase !== "finished");
  const past = sorted.filter((c) => phases.get(c.id)!.phase === "finished");
  const shown = show === "past" ? past : active;
  const views = [
    { key: "active", label: "Active", n: active.length, href: "/team/cohorts" },
    { key: "past", label: "Past", n: past.length, href: "/team/cohorts?show=past" },
  ];
  return (
    <>
      <Counts cohorts={cohorts} phases={phases} />
      <nav className="mb-6 flex items-center gap-6 text-sm" aria-label="Which cohorts">
        {views.map((v) => (
          <Link
            key={v.key}
            href={v.href}
            aria-current={v.key === show ? "page" : undefined}
            className={`cohort-filter ${v.key === show ? "cohort-filter-on" : ""}`}
          >
            {v.label}
            <span className="tabular-nums">{v.n}</span>
          </Link>
        ))}
      </nav>
      {shown.length === 0 ? (
        <div className="border border-dashed border-ink/25 p-10 text-muted">
          {show === "past" ? "No past cohorts yet." : "No active cohorts."}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2 lg:gap-6 2xl:grid-cols-3">
          {shown.map((c) => (
            <CohortCard key={c.id} c={c} phase={phases.get(c.id)!} isAdmin={isAdmin} />
          ))}
        </div>
      )}
    </>
  );
}

async function CohortsHome({ show }: { show: "active" | "past" }) {
  const session = await requireTeam();
  const isAdmin = session.role === "admin";
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(isAdmin)} full>
      <p className="eyebrow mb-4">Summit</p>
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <h1 className="heading-1">Cohorts</h1>
        {isAdmin && (
          <DialogButton label="Add a cohort" title="Add a cohort">
            <ResultForm action={newCohort} submit="Add cohort">
              <label className="flex flex-col gap-2">
                <span className="text-sm text-muted">Name, for example Summit March 2027</span>
                <input name="name" required className={field} />
              </label>
              <div className="flex flex-wrap gap-4">
                <label className="flex flex-col gap-2">
                  <span className="text-sm text-muted">Starts</span>
                  <input type="date" name="startsOn" required className={field} />
                </label>
                <label className="flex flex-col gap-2">
                  <span className="text-sm text-muted">Ends (optional)</span>
                  <input type="date" name="endsOn" className={field} />
                </label>
              </div>
            </ResultForm>
          </DialogButton>
        )}
      </div>
      <Cohorts isAdmin={isAdmin} show={show} />
    </Frame>
  );
}

async function CohortsView({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  return <CohortsHome show={show === "past" ? "past" : "active"} />;
}

export default function CohortsPage({ searchParams }: PageProps<"/team/cohorts">) {
  return (
    <Suspense fallback={<Loading />}>
      <CohortsView searchParams={searchParams as Promise<{ show?: string }>} />
    </Suspense>
  );
}
