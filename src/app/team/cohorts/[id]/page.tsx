// One cohort (redesigned with Mike, 8 Dec 2026): across the top, the
// program (dates, how far through it is, who is in it) beside a card for
// each assessment (a ring of how many have completed it, the breakdown, the
// due date); beneath, the clients, each with where they stand.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { phaseOf } from "@/lib/campaigns/phase.ts";
import { getCohort, NotFoundError, type AssessmentStatus, type CampaignView, type CohortView } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { addCohortMember, changeDueDate, newCampaign } from "../../actions.ts";
import { field, ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { ReleaseButton, ReminderButton } from "../../notify.tsx";
import { RemoveMemberButton } from "../../undoable.tsx";
import { Arrow, clientCount, DateSpan, Faces, initials, PhaseTag, Ring, shortDate, Timeline } from "../parts.tsx";

import { SendRestButton, SendTable, type SendState } from "./send-table.tsx";

export const metadata = { title: "Cohort · Pinnacle" };

type Row = { clientId: string; name: string; member: boolean; hasLogin: boolean; cells: (AssessmentStatus | null)[] };

/** One row per client, with a column for each campaign (review item 15). */
function rowsOf(cohort: CohortView): Row[] {
  const rows = new Map<string, Row>();
  for (const m of cohort.members)
    rows.set(m.id, { clientId: m.id, name: m.name, member: true, hasLogin: m.hasLogin, cells: cohort.campaigns.map(() => null) });
  cohort.campaigns.forEach((k, i) => {
    for (const a of k.assessments) {
      const row = rows.get(a.clientId) ?? { clientId: a.clientId, name: "Former member", member: false, hasLogin: true, cells: cohort.campaigns.map(() => null) };
      row.cells[i] = a;
      rows.set(a.clientId, row);
    }
  });
  return [...rows.values()].sort((x, y) => Number(y.member) - Number(x.member) || x.name.localeCompare(y.name));
}

const stateOf = (a: AssessmentStatus | null): SendState => (!a ? "not-sent" : a.submitted ? "completed" : "sent");

// ---------------------------------------------------------------- top row

/** Members who can be sent a campaign and have not been sent it. */
function toSend(cohort: CohortView, k: CampaignView): string[] {
  const received = new Set(k.assessments.map((a) => a.clientId));
  return cohort.members.filter((m) => m.hasLogin && !received.has(m.id)).map((m) => m.id);
}

function Program({ cohort, isAdmin }: { cohort: CohortView; isAdmin: boolean }) {
  const phase = phaseOf(cohort.startsOn, cohort.endsOn);
  const all = cohort.campaigns.flatMap((k) => k.assessments);
  const toRelease = all.filter((a) => a.submitted && !a.releasedAt).length;
  const overdue = all.filter((a) => a.overdue).length;
  // Admins also see what is still to send, and who cannot be sent anything yet.
  const unsent = isAdmin ? cohort.campaigns.map((k) => ({ label: kindLabel(k.kind), n: toSend(cohort, k).length })) : [];
  const noLogin = isAdmin ? cohort.members.filter((m) => !m.hasLogin).length : 0;
  const nothing = toRelease === 0 && overdue === 0 && noLogin === 0 && unsent.every((u) => u.n === 0);
  return (
    <section className="client-panel flex flex-col bg-panel p-6 sm:p-7 lg:col-span-2 xl:col-span-1">
      <div className="mb-6 flex items-start justify-between gap-4">
        <h2 className="heading-3">Program</h2>
        <PhaseTag phase={phase} />
      </div>
      <DateSpan startsOn={cohort.startsOn} endsOn={cohort.endsOn} />
      <div className="mt-6">
        <Timeline phase={phase} />
      </div>
      <div className="mt-6 flex items-center gap-4 border-t border-ink/10 pt-5">
        <Faces names={cohort.members.map((m) => m.name)} total={cohort.members.length} />
        <p className="text-sm">{clientCount(cohort.members.length)}</p>
      </div>
      <div className="mt-auto pt-6">
        <p className="mb-2 text-xs text-muted">Waiting on the team</p>
        <div className="flex min-h-[1.625rem] flex-wrap items-center gap-2">
          {toRelease > 0 && (
            <span className="status-label status-sent">
              {toRelease} {toRelease === 1 ? "report" : "reports"} to release
            </span>
          )}
          {unsent
            .filter((u) => u.n > 0)
            .map((u) => (
              <span key={u.label} className="status-label status-sent">
                {u.n} {u.label.toLowerCase()} to send
              </span>
            ))}
          {overdue > 0 && <span className="status-label status-overdue">{overdue} past due date</span>}
          {noLogin > 0 && (
            <span className="status-label status-overdue">
              {noLogin} without a login
            </span>
          )}
          {nothing && <span className="status-label status-not-sent">Nothing</span>}
        </div>
      </div>
    </section>
  );
}

function Key({ state, label, n }: { state: string; label: string; n: number }) {
  return (
    <li className="flex items-center gap-2.5 text-sm">
      <span className={`key key-${state}`} aria-hidden />
      <span className="flex-1">{label}</span>
      <span className="font-display tabular-nums">{n}</span>
    </li>
  );
}

function CampaignCard({ cohort, k, isAdmin }: { cohort: CohortView; k: CampaignView; isAdmin: boolean }) {
  const of = Math.max(cohort.members.length, k.tally.sent);
  const released = k.assessments.filter((a) => a.releasedAt).length;
  const label =
    k.tally.sent === 0
      ? { text: "Not sent yet", className: "status-not-sent" }
      : of > 0 && k.tally.submitted >= of
        ? { text: "All completed", className: "status-completed" }
        : { text: "Sent", className: "status-sent" };
  return (
    <section className="client-card flex flex-col bg-panel p-6 sm:p-7">
      <div className="mb-6 flex items-start justify-between gap-4">
        <h2 className="heading-3">{kindLabel(k.kind)}</h2>
        <span className={`status-label ${label.className}`}>{label.text}</span>
      </div>
      <div className="flex items-center gap-6">
        <Ring done={k.tally.submitted} total={of} size={96} />
        <ul className="flex min-w-0 flex-1 flex-col gap-2">
          <Key state="completed" label="Completed" n={k.tally.submitted} />
          <Key state="in-progress" label="In progress" n={k.tally.inProgress} />
          <Key state="not-started" label="Not started" n={k.tally.notStarted} />
          <Key state="not-sent" label="Not sent" n={k.waiting} />
        </ul>
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-ink/10 pt-5">
        <div>
          <dt className="mb-0.5 text-xs text-muted">Reports released</dt>
          <dd className="text-sm">
            {released} of {k.tally.submitted}
          </dd>
        </div>
        <div>
          <dt className="mb-0.5 text-xs text-muted">Set up</dt>
          <dd className="text-sm whitespace-nowrap">{shortDate(k.startedAt)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="mb-0.5 text-xs text-muted">Question set</dt>
          <dd className="text-sm">{k.questionSet}</dd>
        </div>
      </dl>
      <div className="mt-auto flex flex-col gap-5 pt-5">
        {isAdmin && toSend(cohort, k).length > 0 && (
          <SendRestButton cohortId={cohort.id} campaignId={k.id} label={kindLabel(k.kind)} clientIds={toSend(cohort, k)} />
        )}
        {isAdmin ? (
          <ResultForm action={changeDueDate} submit="Save" look="quiet" className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="cohortId" value={cohort.id} />
            <input type="hidden" name="campaignId" value={k.id} />
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-muted">Due date</span>
              <input type="date" name="dueOn" defaultValue={k.dueOn ?? ""} className={field} />
            </label>
          </ResultForm>
        ) : (
          <div>
            <p className="mb-0.5 text-xs text-muted">Due date</p>
            <p className="text-sm">{k.dueOn ? shortDate(k.dueOn) : "None"}</p>
          </div>
        )}
      </div>
    </section>
  );
}

/** The place for a campaign not set up yet; for an Admin, the form to set up the next one. */
function SetUpCard({ cohort, kind, isAdmin }: { cohort: CohortView; kind: "pre" | "post"; isAdmin: boolean }) {
  const next = kind === "pre" || cohort.campaigns.some((k) => k.kind === "pre");
  return (
    <section className="flex flex-col border border-dashed border-ink/25 p-6 sm:p-7">
      <div className="mb-6 flex items-start justify-between gap-4">
        <h2 className="heading-3">{kindLabel(kind)}</h2>
        <span className="status-label status-not-sent">Not set up</span>
      </div>
      <div className="mb-6 flex items-center gap-6">
        <Ring done={0} total={0} size={96} empty />
        <p className="text-sm text-muted">{next ? "Setting up sends nothing." : "Set up the pre-program first."}</p>
      </div>
      {isAdmin && next && (
        <div className="mt-auto">
          {kind === "pre" && cohort.questionSets.length === 0 ? (
            <Link href="/team/content" className="button-quiet gap-2">
              Make a question set live
              <Arrow />
            </Link>
          ) : (
            <ResultForm action={newCampaign} submit={`Set up ${kindLabel(kind).toLowerCase()}`}>
              <input type="hidden" name="cohortId" value={cohort.id} />
              <input type="hidden" name="kind" value={kind} />
              {kind === "pre" && (
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs text-muted">Question set</span>
                  <select name="questionSetId" className={field} defaultValue={cohort.questionSets[0]?.id}>
                    {cohort.questionSets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-muted">Due date (optional)</span>
                <input type="date" name="dueOn" className={field} />
              </label>
            </ResultForm>
          )}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- clients

function Cell({ a, cohortId, isAdmin, label, clientName }: { a: AssessmentStatus | null; cohortId: string; isAdmin: boolean; label: string; clientName: string }) {
  const back = `/team/cohorts/${cohortId}`;
  let tag: { text: string; className: string };
  if (!a) tag = { text: "Not sent", className: "status-not-sent" };
  else if (a.submitted) tag = { text: "Completed", className: "status-completed" };
  else if (a.stage === "in-progress") tag = { text: `${a.answered} of ${a.total} answered`, className: "status-sent" };
  else tag = { text: "Sent", className: "status-sent" };
  return (
    <td data-label={label} className="cohort-cell py-3 pr-4">
      <span className="flex flex-wrap items-center gap-2.5">
        <span className={`status-label ${tag.className}`}>{tag.text}</span>
        {a?.overdue && <span className="status-label status-overdue">Past due date</span>}
        {a?.submitted && (
          <>
            {a.releasedAt ? (
              <span className="status-label status-sent">Released {shortDate(a.releasedAt)}</span>
            ) : (
              isAdmin && <ReleaseButton assessmentId={a.id} back={back} clientName={clientName} />
            )}
            <Link href={`/team/report/${a.id}?from=${encodeURIComponent(back)}`} className="tag tag-link">
              Report
              <Arrow />
            </Link>
          </>
        )}
        {a && !a.submitted && isAdmin && (
          <ReminderButton
            assessmentId={a.id}
            lastInvitedAt={a.lastInvitedAt}
            lastRemindedAt={a.lastRemindedAt}
            back={back}
            look="quiet"
            withNote={false}
          />
        )}
      </span>
    </td>
  );
}

function RowCells({ row: r, cohortId, isAdmin, labels }: { row: Row; cohortId: string; isAdmin: boolean; labels: string[] }) {
  return (
    <>
      <td className="py-3 pr-4">
        <Link href={`/team/clients/${r.clientId}`} className={`person-link ${r.member ? "" : "text-muted"}`}>
          <span className="face" aria-hidden>
            {initials(r.name)}
          </span>
          {r.name}
        </Link>
        {r.member && !r.hasLogin && <span className="status-label status-overdue ml-3">No login</span>}
      </td>
      {r.cells.map((a, i) => (
        <Cell key={i} a={a} cohortId={cohortId} isAdmin={isAdmin} label={`${labels[i]} assessment`} clientName={r.name} />
      ))}
      {isAdmin && (
        <td className="row-action py-1.5 text-right">
          {r.member && <RemoveMemberButton cohortId={cohortId} clientId={r.clientId} clientName={r.name} />}
        </td>
      )}
    </>
  );
}

function Members({ cohort, isAdmin }: { cohort: CohortView; isAdmin: boolean }) {
  const rows = rowsOf(cohort);
  const labels = cohort.campaigns.map((k) => kindLabel(k.kind));
  return (
    <section className="client-panel bg-panel p-6 sm:p-7">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <h2 className="heading-2">{isAdmin ? "Clients" : "Your clients"}</h2>
          <span className="tag">{rows.filter((r) => r.member).length}</span>
        </div>
        {isAdmin && cohort.otherClients.length > 0 && (
          <form action={addCohortMember} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="cohortId" value={cohort.id} />
            <label className="flex flex-col gap-1.5">
              <span className="sr-only">Add a client</span>
              <select name="clientId" className={field} required defaultValue="">
                <option value="" disabled>
                  Choose a client to add…
                </option>
                {cohort.otherClients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="button-quiet !py-[0.6875rem]">
              Add to cohort
            </button>
          </form>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="border border-dashed border-ink/20 p-8 text-muted">No clients in this cohort yet.</div>
      ) : (
        <SendTable
          cohortId={cohort.id}
          campaigns={cohort.campaigns.map((k) => ({ id: k.id, label: kindLabel(k.kind) }))}
          rows={rows.map((r) => ({ clientId: r.clientId, name: r.name, member: r.member, states: r.cells.map(stateOf) }))}
          canSend={isAdmin && cohort.campaigns.length > 0}
          head={
            <>
              <th className="py-2 pr-4 font-normal">Client</th>
              {labels.map((l) => (
                <th key={l} className="py-2 pr-4 font-normal">
                  {l}
                </th>
              ))}
              {isAdmin && (
                <th className="w-12 py-2 font-normal">
                  <span className="sr-only">Remove</span>
                </th>
              )}
            </>
          }
        >
          {rows.map((r) => (
            <RowCells key={r.clientId} row={r} cohortId={cohort.id} isAdmin={isAdmin} labels={labels} />
          ))}
        </SendTable>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- the page

async function Cohort({ id, isAdmin }: { id: string; isAdmin: boolean }) {
  const cohort = await getCohort(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const pre = cohort.campaigns.find((k) => k.kind === "pre");
  const post = cohort.campaigns.find((k) => k.kind === "post");
  return (
    <>
      <Link href="/team/cohorts" className="tag tag-link mb-6 gap-2">
        <span className="rotate-180">
          <Arrow />
        </span>
        All cohorts
      </Link>
      <p className="eyebrow mb-3">Cohort</p>
      <h1 className="mb-10 heading-1">{cohort.name}</h1>

      <div className="mb-8 grid gap-5 lg:grid-cols-2 lg:gap-6 xl:grid-cols-3">
        <Program cohort={cohort} isAdmin={isAdmin} />
        {pre ? <CampaignCard cohort={cohort} k={pre} isAdmin={isAdmin} /> : <SetUpCard cohort={cohort} kind="pre" isAdmin={isAdmin} />}
        {post ? <CampaignCard cohort={cohort} k={post} isAdmin={isAdmin} /> : <SetUpCard cohort={cohort} kind="post" isAdmin={isAdmin} />}
      </div>

      <Members cohort={cohort} isAdmin={isAdmin} />
    </>
  );
}

async function CohortPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireTeam();
  const { id } = await params;
  const isAdmin = session.role === "admin";
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(isAdmin)} full>
      <Cohort id={id} isAdmin={isAdmin} />
    </Frame>
  );
}

export default function Page({ params }: PageProps<"/team/cohorts/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <CohortPage params={params} />
    </Suspense>
  );
}
