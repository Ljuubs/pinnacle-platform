// The client hub: everything about one client in one place.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getClientHub, NotFoundError } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel, longDate } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { teamLinks } from "../../nav.ts";
import { ReminderButton } from "../../notify.tsx";
import { StatusText } from "../../status.tsx";

export const metadata = { title: "Client · Pinnacle" };

const heading = "mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light";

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
      <h1 className="mb-2 text-3xl font-light">{hub.name}</h1>
      <p className="mb-10 text-sm text-pinnacle-gray-blue">
        Client since {longDate(hub.addedAt)}
        {hub.isFake && " · invented person"}
      </p>

      <section className="mb-12">
        <h2 className={heading}>Assessments</h2>
        {hub.assessments.length === 0 && (
          <p className="text-pinnacle-gray-blue">None yet. Assessments are sent through a cohort&rsquo;s campaign.</p>
        )}
        <ul className="flex flex-col gap-5">
          {hub.assessments.map((a) => (
            <li key={a.id} className="border-t border-pinnacle-gray-blue/20 pt-4 first:border-t-0 first:pt-0">
              <p className="mb-1">
                {kindLabel(a.kind)} assessment
                <span className="text-pinnacle-gray-blue"> · {a.campaignLabel ?? "sent before campaigns"}</span>
              </p>
              <p className="text-sm">
                <StatusText stage={a} />
              </p>
              <p className="mt-1 text-sm text-pinnacle-gray-blue">
                Sent {longDate(a.sentAt)}
                {a.dueOn && ` · due ${longDate(a.dueOn)}`}
                {a.stage === "in-progress" && a.lastSavedAt && ` · last saved ${longDate(a.lastSavedAt)}`}
              </p>
              {a.submitted ? (
                <p className="mt-2 text-sm">
                  <Link href={`/team/report/${a.id}`} className="underline underline-offset-4">
                    View report
                  </Link>
                  <span className="text-pinnacle-gray-blue">
                    {" "}
                    · {a.releasedAt ? `released to the client ${longDate(a.releasedAt)}` : "not yet released to the client"}
                  </span>
                </p>
              ) : (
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
        {hub.cohorts.length === 0 && <p className="text-pinnacle-gray-blue">Not in a cohort yet.</p>}
        <ul className="flex flex-col gap-2">
          {hub.cohorts.map((c) => (
            <li key={c.id}>
              <Link href={`/team/cohorts/${c.id}`} className="underline underline-offset-4">
                {c.name}
              </Link>
              <span className="text-sm text-pinnacle-gray-blue"> · {dates(c.startsOn, c.endsOn)}</span>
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
              <span className="text-sm text-pinnacle-gray-blue">
                {" "}
                · two-factor login {hub.login.twoFactor ? "on" : "not set up (offered, not required)"} ·{" "}
                <Link href={`/team/accounts/${hub.login.userId}`} className="underline underline-offset-4">
                  manage login
                </Link>
              </span>
            </p>
          ) : (
            <p className="text-pinnacle-gray-blue">
              No login yet.{" "}
              <Link href="/team/accounts" className="underline underline-offset-4">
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
          {hub.coaches.length === 0 && <p className="text-pinnacle-gray-blue">None assigned.</p>}
          <ul className="flex flex-col gap-2">
            {hub.coaches.map((c) => (
              <li key={c.name}>
                {c.name}
                <span className="text-sm text-pinnacle-gray-blue">
                  {" "}
                  · report sections open: {c.sections.length ? c.sections.join(", ") : "none"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm">
            <Link href="/team/accounts" className="underline underline-offset-4">
              Change coach access
            </Link>
          </p>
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
