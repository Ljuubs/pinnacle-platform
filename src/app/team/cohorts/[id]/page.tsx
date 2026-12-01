// One cohort: its clients, and its pre- and post-program campaigns with where
// each client stands.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getCohort, NotFoundError, type CohortView } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel, longDate } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { addCohortMember, changeDueDate, newCampaign, removeCohortMember, sendToNewMembers } from "../../actions.ts";
import { field, ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { ReminderButton } from "../../notify.tsx";
import { StatusText } from "../../status.tsx";

export const metadata = { title: "Cohort · Pinnacle" };

const heading = "mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light";
const quiet = "text-sm text-pinnacle-gray-blue underline underline-offset-4";

function Campaigns({ cohort, isAdmin }: { cohort: CohortView; isAdmin: boolean }) {
  const nameOf = new Map(cohort.members.map((m) => [m.id, m.name]));
  return (
    <div className="flex flex-col gap-12">
      {cohort.campaigns.map((k) => (
        <section key={k.id}>
          <h2 className={heading}>{kindLabel(k.kind)} assessment</h2>
          <p className="mb-1">
            {k.tally.submitted} of {k.tally.sent} submitted
            <span className="text-pinnacle-gray-blue">
              {" "}
              · {k.tally.inProgress} in progress · {k.tally.notStarted} not started
            </span>
          </p>
          <p className="mb-6 text-sm text-pinnacle-gray-blue">
            Started {longDate(k.startedAt)} · {k.questionSet}
            {k.dueOn ? ` · due ${longDate(k.dueOn)}` : " · no due date"}
          </p>
          <table className="mb-6 w-full text-left text-sm">
            <thead className="text-pinnacle-gray-blue">
              <tr>
                <th className="py-2 pr-3 font-normal">Client</th>
                <th className="py-2 pr-3 font-normal">Status</th>
                <th className="py-2 font-normal" />
              </tr>
            </thead>
            <tbody>
              {k.assessments.map((a) => (
                <tr key={a.id} className="border-t border-pinnacle-gray-blue/20 align-top">
                  <td className="py-2 pr-3">
                    <Link href={`/team/clients/${a.clientId}`} className="underline underline-offset-4">
                      {nameOf.get(a.clientId) ?? "Former member"}
                    </Link>
                  </td>
                  <td className="py-2 pr-3">
                    <StatusText stage={a} />
                  </td>
                  <td className="py-2">
                    {a.submitted ? (
                      <span className="flex flex-col gap-1">
                        <Link href={`/team/report/${a.id}`} className="underline underline-offset-4">
                          Report
                        </Link>
                        <span className="text-xs text-pinnacle-gray-blue">
                          {a.releasedAt ? `Released ${longDate(a.releasedAt)}` : "Not yet released"}
                        </span>
                      </span>
                    ) : (
                      <ReminderButton assessmentId={a.id} lastInvitedAt={a.lastInvitedAt} lastRemindedAt={a.lastRemindedAt} back={`/team/cohorts/${cohort.id}`} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {isAdmin && (
            <div className="flex flex-col gap-6">
              {k.waiting > 0 && (
                <form action={sendToNewMembers} className="flex flex-wrap items-baseline gap-3">
                  <input type="hidden" name="cohortId" value={cohort.id} />
                  <input type="hidden" name="campaignId" value={k.id} />
                  <span className="text-sm">
                    {k.waiting} {k.waiting === 1 ? "client in this cohort has" : "clients in this cohort have"} not received it.
                  </span>
                  <button type="submit" className="rounded bg-pinnacle-violet px-4 py-1.5 text-sm text-white">
                    Send to {k.waiting === 1 ? "them" : `all ${k.waiting}`}
                  </button>
                </form>
              )}
              <ResultForm action={changeDueDate} submit="Save due date" className="flex flex-wrap items-end gap-4">
                <input type="hidden" name="cohortId" value={cohort.id} />
                <input type="hidden" name="campaignId" value={k.id} />
                <label className="flex flex-col gap-2">
                  <span className="text-sm text-pinnacle-gray-blue">Due date (leave empty for none)</span>
                  <input type="date" name="dueOn" defaultValue={k.dueOn ?? ""} className={field} />
                </label>
              </ResultForm>
            </div>
          )}
        </section>
      ))}
    </div>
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
      <p className="mb-6 text-sm text-pinnacle-gray-blue">
        {kind === "pre"
          ? "Every client in the cohort receives the assessment in their portal at once, and each client with a login is invited by email. Starting locks the chosen question set for good: its questions can never be edited again, so the post-program assessment uses exactly the same ones. A rewrite becomes a new version for later cohorts."
          : "Uses the same question set as the pre-program assessment, as agreed. Every client in the cohort receives it in their portal at once, and each client with a login is invited by email."}
      </p>
      {cohort.members.length === 0 ? (
        <p className="text-pinnacle-gray-blue">Add clients to the cohort first.</p>
      ) : (
        <ResultForm action={newCampaign} submit={`Start and send to ${cohort.members.length} ${cohort.members.length === 1 ? "client" : "clients"}`}>
          <input type="hidden" name="cohortId" value={cohort.id} />
          <input type="hidden" name="kind" value={kind} />
          {kind === "pre" && (
            <label className="flex flex-col gap-2">
              <span className="text-sm text-pinnacle-gray-blue">Question set</span>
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
            <span className="text-sm text-pinnacle-gray-blue">Due date (optional)</span>
            <input type="date" name="dueOn" className={field} />
          </label>
        </ResultForm>
      )}
    </section>
  );
}

function Members({ cohort, isAdmin }: { cohort: CohortView; isAdmin: boolean }) {
  return (
    <section className="mt-12">
      <h2 className={heading}>{isAdmin ? "Clients in this cohort" : "Your clients in this cohort"}</h2>
      {cohort.members.length === 0 && <p className="mb-4 text-pinnacle-gray-blue">None yet.</p>}
      <ul className="mb-6 flex flex-col gap-2">
        {cohort.members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-baseline gap-x-4">
            <Link href={`/team/clients/${m.id}`} className="underline underline-offset-4">
              {m.name}
            </Link>
            {isAdmin && (
              <form action={removeCohortMember}>
                <input type="hidden" name="cohortId" value={cohort.id} />
                <input type="hidden" name="clientId" value={m.id} />
                <button type="submit" className={quiet}>
                  Remove from cohort
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {isAdmin && cohort.otherClients.length > 0 && (
        <form action={addCohortMember} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="cohortId" value={cohort.id} />
          <label className="flex flex-col gap-2">
            <span className="text-sm text-pinnacle-gray-blue">Add a client</span>
            <select name="clientId" className={field}>
              {cohort.otherClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="rounded border border-pinnacle-light/60 px-4 py-2 text-sm">
            Add
          </button>
        </form>
      )}
      {isAdmin && cohort.campaigns.length > 0 && (
        <p className="mt-4 text-sm text-pinnacle-gray-blue">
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
      <h1 className="mb-2 text-3xl font-light">{cohort.name}</h1>
      <p className="mb-10 text-sm text-pinnacle-gray-blue">
        {cohort.endsOn ? `${longDate(cohort.startsOn)} to ${longDate(cohort.endsOn)}` : `From ${longDate(cohort.startsOn)}`}
      </p>
      <Campaigns cohort={cohort} isAdmin={isAdmin} />
      {cohort.campaigns.length === 0 && !isAdmin && <p className="text-pinnacle-gray-blue">No campaign started yet.</p>}
      {isAdmin && <StartCampaign cohort={cohort} />}
      <Members cohort={cohort} isAdmin={isAdmin} />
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
