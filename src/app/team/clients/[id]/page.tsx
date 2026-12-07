// The client hub: everything about one client in one place.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getClientHub, NotFoundError } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel, longDate } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { deleteClient, inviteClient, saveClientDetails } from "../../actions.ts";
import { DialogButton } from "../../dialog-button.tsx";
import { field, ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { ReleaseButton, ReminderButton } from "../../notify.tsx";
import { StatusText } from "../../status.tsx";

export const metadata = { title: "Client · Pinnacle" };

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";

const FIELD_NAME = { name: "Name", email: "Email", phone: "Phone" } as const;
const SOURCE_NAME: Record<string, string> = { manual: "entered by hand" };

function dates(startsOn: string, endsOn: string | null) {
  return endsOn ? `${longDate(startsOn)} to ${longDate(endsOn)}` : `from ${longDate(startsOn)}`;
}

const HELD = "the invitation email was not sent. Open “send the invitation again or manage the login” under Login to see why and send it again.";
const DONE: Record<string, string> = {
  added: "Client added.",
  "added-invited": "Client added, and a login invitation emailed to them.",
  "added-invite-held": `Client added and their login created, but ${HELD}`,
  "invite-failed": "Client added, but no login was created. Use “Send login invitation” under Login to see why.",
  invited: "Login invitation emailed.",
  "invite-held": `Login created, but ${HELD}`,
};

async function Hub({ id, done }: { id: string; done?: string }) {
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
      {done && DONE[done] && (
        <p role="status" className="mb-10 notice text-sm">
          {DONE[done]}
        </p>
      )}

      <section className="mb-12">
        <div className="mb-4 flex items-end justify-between gap-4 border-b border-ink/15 pb-3">
          <h2 className="heading-2">Details</h2>
          {hub.detailHistory !== undefined && (
            <DialogButton label="Edit details" title="Edit details">
              <p className="mb-6 text-sm text-muted">
                Invented details only until the security review. Every change is recorded with the value it replaced.
                The name is also used by the client&rsquo;s login and in their emails.
              </p>
              <ResultForm action={saveClientDetails} submit="Save details" keep>
                <input type="hidden" name="clientId" value={hub.id} />
                <label className="flex flex-col gap-2">
                  <span className="text-sm text-muted">Name</span>
                  <input name="name" required defaultValue={hub.name} autoComplete="off" className={field} />
                </label>
                <label className="flex flex-col gap-2">
                  <span className="text-sm text-muted">Email</span>
                  <input
                    name="email"
                    type="email"
                    defaultValue={hub.details.email ?? ""}
                    autoComplete="off"
                    className={field}
                  />
                </label>
                <label className="flex flex-col gap-2">
                  <span className="text-sm text-muted">Phone, with the country code (for example +44 20 7946 0000)</span>
                  <input
                    name="phone"
                    type="tel"
                    defaultValue={hub.details.phone ?? ""}
                    autoComplete="off"
                    className={field}
                  />
                </label>
              </ResultForm>
            </DialogButton>
          )}
        </div>
        <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-2">
          <dt className="text-sm text-muted">Name</dt>
          <dd>{hub.name}</dd>
          <dt className="text-sm text-muted">Email</dt>
          <dd className="break-all">
            {hub.details.email ? (
              <a href={`mailto:${hub.details.email}`} className="link">
                {hub.details.email}
              </a>
            ) : (
              <span className="text-muted">Not given</span>
            )}
          </dd>
          <dt className="text-sm text-muted">Phone</dt>
          <dd>
            {hub.details.phone ? (
              <a href={`tel:${hub.details.phone.replace(/[^0-9+]/g, "")}`} className="link">
                {hub.details.phone}
              </a>
            ) : (
              <span className="text-muted">Not given</span>
            )}
          </dd>
        </dl>
        {hub.login && hub.details.email && hub.login.email !== hub.details.email && (
          <p className="mt-3 text-sm text-muted">Their login uses a different address: {hub.login.email}.</p>
        )}
        {hub.detailHistory && hub.detailHistory.length > 0 && (
          <details className="group mt-5">
            <summary className="cursor-pointer list-none text-sm text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
              <span aria-hidden className="mr-2 inline-block transition-transform group-open:rotate-90">
                ›
              </span>
              Changes to these details ({hub.detailHistory.length})
            </summary>
            <ul className="mt-3 flex flex-col gap-2 text-sm">
              {hub.detailHistory.map((h, i) => (
                <li key={i}>
                  {FIELD_NAME[h.field]}: {h.oldValue ? <s className="text-muted">{h.oldValue}</s> : null}
                  {h.oldValue ? " → " : ""}
                  {h.newValue ?? <span className="text-muted">removed</span>}
                  <span className="text-muted">
                    {" "}
                    · {SOURCE_NAME[h.source] ?? `from ${h.source}`}
                    {h.changedBy ? ` by ${h.changedBy}` : ""}, {longDate(h.changedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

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

      {hub.login !== undefined && (
        <section className="mb-12">
          <h2 className={heading}>Login</h2>
          {hub.login ? (
            <>
              <p>
                {hub.login.state === "invited" ? "Invitation sent, not yet accepted" : "Has a login"}
                <span className="text-muted"> · {hub.login.email}</span>
              </p>
              <p className="mt-1 text-sm text-muted">
                Two-factor login {hub.login.twoFactor ? "on" : "not set up (offered, not required)"} ·{" "}
                <Link href={`/team/accounts/${hub.login.userId}`} className="link">
                  {hub.login.state === "invited" ? "send the invitation again or manage the login" : "manage login"}
                </Link>
              </p>
            </>
          ) : hub.details.email ? (
            <>
              <p className="mb-4 text-muted">
                No login yet. An invitation emails {hub.details.email} a link to choose a password and see their
                assessments and released reports.
              </p>
              <ResultForm action={inviteClient} submit="Send login invitation">
                <input type="hidden" name="clientId" value={hub.id} />
                <input type="hidden" name="name" value={hub.name} />
                <input type="hidden" name="email" value={hub.details.email} />
              </ResultForm>
            </>
          ) : (
            <p className="text-muted">
              No login yet. Add their email with &ldquo;Edit details&rdquo; above, then send them a login invitation
              from here.
            </p>
          )}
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

async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const session = await requireTeam();
  const { id } = await params;
  const { done } = await searchParams;
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(session.role === "admin")}>
      <Hub id={id} done={done} />
    </Frame>
  );
}

export default function Page({ params, searchParams }: PageProps<"/team/clients/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ClientPage params={params} searchParams={searchParams as Promise<{ done?: string }>} />
    </Suspense>
  );
}
