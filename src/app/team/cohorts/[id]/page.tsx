// One cohort: its clients, and its pre- and post-program campaigns with where
// each client stands.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getCohort, NotFoundError, type AssessmentStatus, type CohortView } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel, longDate } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { addCohortMember, changeDueDate, newCampaign, sendToNewMembers } from "../../actions.ts";
import { field, ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { ReleaseButton, ReminderButton } from "../../notify.tsx";
import { StatusText } from "../../status.tsx";
import { RemoveMemberButton } from "../../undoable.tsx";

export const metadata = { title: "Cohort · Pinnacle" };

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";

type Row = { clientId: string; name: string; member: boolean; cells: (AssessmentStatus | null)[] };

/** One row per client, with a column for each campaign (review item 15). */
function rowsOf(cohort: CohortView): Row[] {
  const rows = new Map<string, Row>();
  for (const m of cohort.members) rows.set(m.id, { clientId: m.id, name: m.name, member: true, cells: cohort.campaigns.map(() => null) });
  cohort.campaigns.forEach((k, i) => {
    for (const a of k.assessments) {
      const row = rows.get(a.clientId) ?? { clientId: a.clientId, name: "Former member", member: false, cells: cohort.campaigns.map(() => null) };
      row.cells[i] = a;
      rows.set(a.clientId, row);
    }
  });
  return [...rows.values()].sort((x, y) => Number(y.member) - Number(x.member) || x.name.localeCompare(y.name));
}

function Cell({ a, cohortId, isAdmin, label }: { a: AssessmentStatus | null; cohortId: string; isAdmin: boolean; label: string }) {
  if (!a)
    return (
      <td data-label={label} className="py-3 pr-4 text-muted">
        Not sent
      </td>
    );
  return (
    <td data-label={label} className="py-3 pr-4">
      <span className="flex flex-col gap-1.5">
        <StatusText stage={a} />
        {a.submitted ? (
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            <Link href={`/team/report/${a.id}`} className="link" target="_blank" rel="noopener">
              Report
            </Link>
            <span className="text-xs text-muted">{a.releasedAt ? `Released ${longDate(a.releasedAt)}` : "Not yet released"}</span>
          </span>
        ) : null}
        {a.submitted && isAdmin && !a.releasedAt && (
          <span className="mt-1">
            <ReleaseButton assessmentId={a.id} back={`/team/cohorts/${cohortId}`} />
          </span>
        )}
        {!a.submitted && (
          <ReminderButton assessmentId={a.id} lastInvitedAt={a.lastInvitedAt} lastRemindedAt={a.lastRemindedAt} back={`/team/cohorts/${cohortId}`} />
        )}
      </span>
    </td>
  );
}

function Campaigns({ cohort, isAdmin }: { cohort: CohortView; isAdmin: boolean }) {
  if (cohort.campaigns.length === 0) return null;
  return (
    <section className="mb-12 grid gap-8 md:grid-cols-2">
      {cohort.campaigns.map((k) => (
        <div key={k.id} className="flex flex-col gap-3">
          <h2 className="border-b border-ink/15 pb-3 heading-3">{kindLabel(k.kind)} assessment</h2>
          <p>
            {k.tally.submitted} of {k.tally.sent} submitted
            <span className="text-muted">
              {" "}
              · {k.tally.inProgress} in progress · {k.tally.notStarted} not started
            </span>
          </p>
          <p className="text-sm text-muted">
            Started {longDate(k.startedAt)} · {k.questionSet}
            {k.dueOn ? ` · due ${longDate(k.dueOn)}` : " · no due date"}
          </p>
          {isAdmin && k.waiting > 0 && (
            <form action={sendToNewMembers} className="flex flex-wrap items-baseline gap-3">
              <input type="hidden" name="cohortId" value={cohort.id} />
              <input type="hidden" name="campaignId" value={k.id} />
              <span className="text-sm">
                {k.waiting} {k.waiting === 1 ? "client in this cohort has" : "clients in this cohort have"} not received it.
              </span>
              <button type="submit" className="button !py-1.5 !px-4">
                Send to {k.waiting === 1 ? "them" : `all ${k.waiting}`}
              </button>
            </form>
          )}
          {isAdmin && (
            <ResultForm action={changeDueDate} submit="Save due date" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="cohortId" value={cohort.id} />
              <input type="hidden" name="campaignId" value={k.id} />
              <label className="flex flex-col gap-2">
                <span className="text-sm text-muted">Due date (leave empty for none)</span>
                <input type="date" name="dueOn" defaultValue={k.dueOn ?? ""} className={field} />
              </label>
            </ResultForm>
          )}
        </div>
      ))}
    </section>
  );
}

function StartCampaign({ cohort }: { cohort: CohortView }) {
  const hasPre = cohort.campaigns.some((k) => k.kind === "pre");
  const hasPost = cohort.campaigns.some((k) => k.kind === "post");
  if (hasPre && hasPost) return null;
  const kind = hasPre ? "post" : "pre";
  return (
    <section className="mt-12">
      <h2 className={heading}>Start the {kindLabel(kind).toLowerCase()} campaign</h2>
      <p className="mb-6 text-sm text-muted">
        {kind === "pre"
          ? "Every client in the cohort receives the assessment in their portal at once, and each client with a login is invited by email. Starting locks the chosen question set for good: its questions can never be edited again, so the post-program assessment uses exactly the same ones. A rewrite becomes a new version for later cohorts."
          : "Uses the same question set as the pre-program assessment, as agreed. Every client in the cohort receives it in their portal at once, and each client with a login is invited by email."}
      </p>
      {cohort.members.length === 0 ? (
        <p className="text-muted">Add clients to the cohort first.</p>
      ) : (
        <ResultForm action={newCampaign} submit={`Start and send to ${cohort.members.length} ${cohort.members.length === 1 ? "client" : "clients"}`}>
          <input type="hidden" name="cohortId" value={cohort.id} />
          <input type="hidden" name="kind" value={kind} />
          {kind === "pre" && (
            <label className="flex flex-col gap-2">
              <span className="text-sm text-muted">Question set</span>
              <select name="questionSetId" className={field} defaultValue={cohort.questionSets[0]?.id}>
                {cohort.questionSets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                    {s.locked ? " (locked)" : " (draft: starting the campaign locks it)"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Due date (optional)</span>
            <input type="date" name="dueOn" className={field} />
          </label>
        </ResultForm>
      )}
    </section>
  );
}

function Members({ cohort, isAdmin }: { cohort: CohortView; isAdmin: boolean }) {
  const rows = rowsOf(cohort);
  const labels = cohort.campaigns.map((k) => kindLabel(k.kind));
  return (
    <section>
      <h2 className={heading}>{isAdmin ? "Clients in this cohort" : "Your clients in this cohort"}</h2>
      {rows.length === 0 ? (
        <p className="mb-6 text-muted">None yet.</p>
      ) : (
        <table className="stack-table mb-6 table">
          <thead>
            <tr>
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
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.clientId} className="align-top">
                <td className="py-3 pr-4">
                  {r.member ? (
                    <Link href={`/team/clients/${r.clientId}`} className="link">
                      {r.name}
                    </Link>
                  ) : (
                    <Link href={`/team/clients/${r.clientId}`} className="link text-muted">
                      {r.name}
                    </Link>
                  )}
                </td>
                {r.cells.map((a, i) => (
                  <Cell key={i} a={a} cohortId={cohort.id} isAdmin={isAdmin} label={labels[i]} />
                ))}
                {isAdmin && (
                  <td className="row-action py-1.5 text-right">
                    {r.member && <RemoveMemberButton cohortId={cohort.id} clientId={r.clientId} clientName={r.name} />}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {isAdmin && cohort.otherClients.length > 0 && (
        <form action={addCohortMember} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="cohortId" value={cohort.id} />
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Add a client</span>
            <select name="clientId" className={field} required defaultValue="">
              <option value="" disabled>
                Choose a client…
              </option>
              {cohort.otherClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="button-quiet !py-[0.6875rem]">
            Add
          </button>
        </form>
      )}
      {isAdmin && cohort.campaigns.length > 0 && (
        <p className="mt-4 text-sm text-muted">
          A client added after a campaign has started receives it when you press &ldquo;Send&rdquo; above. Removing a
          client keeps the assessments already sent to them.
        </p>
      )}
    </section>
  );
}

async function Cohort({ id, isAdmin }: { id: string; isAdmin: boolean }) {
  const cohort = await getCohort(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  return (
    <>
      <p className="eyebrow mb-4">Cohort</p>
      <h1 className="mb-2 heading-1">{cohort.name}</h1>
      <p className="mb-10 text-sm text-muted">
        {cohort.endsOn ? `${longDate(cohort.startsOn)} to ${longDate(cohort.endsOn)}` : `From ${longDate(cohort.startsOn)}`}
      </p>
      <Campaigns cohort={cohort} isAdmin={isAdmin} />
      {cohort.campaigns.length === 0 && !isAdmin && <p className="mb-10 text-muted">No campaign started yet.</p>}
      <Members cohort={cohort} isAdmin={isAdmin} />
      {isAdmin && <StartCampaign cohort={cohort} />}
    </>
  );
}

async function CohortPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireTeam();
  const { id } = await params;
  const isAdmin = session.role === "admin";
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(isAdmin)}>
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
