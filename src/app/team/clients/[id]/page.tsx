// The client hub: everything about one client in one place.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getClientHub, NotFoundError } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel, longDate } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { deleteClient } from "../../actions.ts";
import { ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { ReleaseButton, ReminderButton } from "../../notify.tsx";
import { StatusText } from "../../status.tsx";

export const metadata = { title: "Client · Pinnacle" };

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";

function dates(startsOn: string, endsOn: string | null) {
  return endsOn ? `${longDate(startsOn)} to ${longDate(endsOn)}` : `from ${longDate(startsOn)}`;
}

async function Hub({ id }: { id: string }) {
  const hub = await getClientHub(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  return (
    <>
      <p className="eyebrow mb-4">Client</p>
      <h1 className="mb-2 heading-1">{hub.name}</h1>
      <p className="mb-10 text-sm text-muted">
        Client since {longDate(hub.addedAt)}
        {hub.isFake && " · invented person"}
      </p>

      <section className="mb-12">
        <h2 className={heading}>Assessments</h2>
        {hub.assessments.length === 0 && (
          <p className="text-muted">None yet. Assessments are sent through a cohort&rsquo;s campaign.</p>
        )}
        <ul className="flex flex-col gap-5">
          {hub.assessments.map((a) => (
            <li key={a.id} className="border-t border-ink/10 pt-4 first:border-t-0 first:pt-0">
              <p className="mb-1">
                {kindLabel(a.kind)} assessment
                <span className="text-muted"> · {a.campaignLabel ?? "sent before campaigns"}</span>
              </p>
              <p className="text-sm">
                <StatusText stage={a} />
              </p>
              <p className="mt-1 text-sm text-muted">
                Sent {longDate(a.sentAt)}
                {a.dueOn && ` · due ${longDate(a.dueOn)}`}
                {a.stage === "in-progress" && a.lastSavedAt && ` · last saved ${longDate(a.lastSavedAt)}`}
              </p>
              {a.submitted ? (
                <p className="mt-2 text-sm">
                  <Link href={`/team/report/${a.id}`} className="link" target="_blank" rel="noopener">
                    View report
                  </Link>
                  <span className="text-muted">
                    {" "}
                    · {a.releasedAt ? `released to the client ${longDate(a.releasedAt)}` : "not yet released to the client"}
                  </span>
                </p>
              ) : null}
              {a.submitted && !a.releasedAt && hub.login !== undefined ? (
                <div className="mt-3">
                  <ReleaseButton assessmentId={a.id} back={`/team/clients/${hub.id}`} />
                </div>
              ) : a.submitted ? null : (
                <div className="mt-2">
                  <ReminderButton assessmentId={a.id} lastInvitedAt={a.lastInvitedAt} lastRemindedAt={a.lastRemindedAt} back={`/team/clients/${hub.id}`} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-12">
        <h2 className={heading}>Cohorts</h2>
        {hub.cohorts.length === 0 && <p className="text-muted">Not in a cohort yet.</p>}
        <ul className="flex flex-col gap-2">
          {hub.cohorts.map((c) => (
            <li key={c.id}>
              <Link href={`/team/cohorts/${c.id}`} className="link">
                {c.name}
              </Link>
              <span className="text-sm text-muted"> · {dates(c.startsOn, c.endsOn)}</span>
            </li>
          ))}
        </ul>
      </section>

      {hub.login !== undefined && (
        <section className="mb-12">
          <h2 className={heading}>Login</h2>
          {hub.login ? (
            <p>
              {hub.login.email}
              <span className="text-sm text-muted">
                {" "}
                · two-factor login {hub.login.twoFactor ? "on" : "not set up (offered, not required)"} ·{" "}
                <Link href={`/team/accounts/${hub.login.userId}`} className="link">
                  manage login
                </Link>
              </span>
            </p>
          ) : (
            <p className="text-muted">
              No login yet.{" "}
              <Link href="/team/accounts" className="link">
                Create one
              </Link>
              .
            </p>
          )}
        </section>
      )}

      {hub.coaches !== undefined && (
        <section className="mb-12">
          <h2 className={heading}>Coaches and therapists</h2>
          {hub.coaches.length === 0 && <p className="text-muted">None assigned.</p>}
          <ul className="flex flex-col gap-2">
            {hub.coaches.map((c) => (
              <li key={c.name}>
                {c.name}
                <span className="text-sm text-muted">
                  {" "}
                  · report sections open: {c.sections.length ? c.sections.join(", ") : "none"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm">
            <Link href="/team/accounts?tab=coaches" className="link">
              Change coach access
            </Link>
          </p>
        </section>
      )}

      {hub.login !== undefined && hub.assessments.every((a) => a.stage === "not-started") && (
        <section className="mb-12">
          <h2 className={heading}>Delete this client</h2>
          <p className="mb-4 text-sm text-muted">
            For a profile made by mistake. Possible only while no answer has been saved and no report released; after
            that the profile is kept for good. Deleting also removes{" "}
            {hub.login ? "their login, " : ""}their place in any cohort and any unanswered assessment. It cannot be undone.
          </p>
          <ResultForm action={deleteClient} submit="Delete this client">
            <input type="hidden" name="clientId" value={hub.id} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" required /> Delete {hub.name} for good
            </label>
          </ResultForm>
        </section>
      )}
    </>
  );
}

async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireTeam();
  const { id } = await params;
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(session.role === "admin")}>
      <Hub id={id} />
    </Frame>
  );
}

export default function Page({ params }: PageProps<"/team/clients/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ClientPage params={params} />
    </Suspense>
  );
}
