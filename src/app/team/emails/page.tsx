// Admins only: the notification emails. Whether sending is set up, the
// wording of every email (grouped, each opening to its own page to edit),
// and every email recorded, one line each, opening to show what it said
// and what happened.

import Link from "next/link";
import { Suspense } from "react";

import {
  renderEmail,
  recipientsOf,
  sampleEmail,
  WORDING_GROUPS,
  WORDING_NAME,
  type EmailKind,
} from "@/lib/email/templates.ts";
import { listOutbox, type OutboxEmail } from "@/lib/server/email.ts";
import { requireAdmin } from "@/lib/server/session.ts";
import { loadWording, type CurrentWording } from "@/lib/server/wording.ts";

import { kindLabel, longDate } from "../../format.ts";
import { Frame, Loading } from "../../frame.tsx";
import { sendWaitingEmails } from "../actions.ts";
import { ResultForm } from "../forms.tsx";
import { teamLinks } from "../nav.ts";

export const metadata = { title: "Emails · Pinnacle" };

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";

/** How many recorded emails show before "Show all". */
const FIRST = 25;

const STATUS: Record<OutboxEmail["status"], string> = {
  pending: "Waiting to send",
  sent: "Sent",
  held: "Held (not sent)",
  failed: "Failed",
  expired: "Expired (not sent)",
};

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(new Date(iso)) + " UTC";

const shortDay = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(iso));

function StatusMark({ status }: { status: OutboxEmail["status"] }) {
  const mark = status === "sent" ? "marker marker-filled" : status === "pending" ? "marker" : "marker !border-muted/50";
  return (
    <span className={`inline-flex items-center gap-2 ${status === "sent" || status === "pending" ? "" : "text-muted"}`}>
      <span className={`${mark} !h-2 !w-2`} aria-hidden />
      {STATUS[status]}
    </span>
  );
}

function Wording({ wording, siteUrl }: { wording: Record<string, CurrentWording>; siteUrl: string }) {
  return (
    <section className="mb-16">
      <h2 className={heading}>Wording</h2>
      <p className="mb-8 text-sm text-muted">
        Open an email to read or change its wording. Names, the assessment and the due date are filled in for each
        person.
      </p>
      <div className="flex flex-col gap-10">
        {WORDING_GROUPS.map((group) => (
          <div key={group.title}>
            <h3 className="eyebrow mb-3">{group.title}</h3>
            <ul className="border-t border-ink/10">
              {group.kinds.map((kind) => {
                const w = wording[kind];
                return (
                  <li key={kind} className="border-b border-ink/10">
                    <Link
                      href={`/team/emails/${kind}`}
                      className="group grid gap-x-6 gap-y-1 py-4 transition-colors hover:bg-ink/[0.03] sm:grid-cols-[14rem_minmax(0,1fr)_auto] sm:items-baseline sm:px-2"
                    >
                      <span>
                        <span className="link">{WORDING_NAME[kind]}</span>
                      </span>
                      <span className="min-w-0 text-sm">
                        <span className="block truncate">{sampleEmail(kind, w, siteUrl).subject}</span>
                        <span className="block text-xs text-muted">To: {recipientsOf(kind)}</span>
                      </span>
                      <span className="text-xs whitespace-nowrap text-muted">
                        {w.edited ? `Changed ${shortDay(w.edited.at)}` : "Original wording"}
                        <span
                          aria-hidden
                          className="ml-3 inline-block transition-transform group-hover:translate-x-0.5"
                        >
                          →
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-6 text-xs text-muted">Due dates are written in full, for example {longDate("2027-01-11")}.</p>
    </section>
  );
}

function Recorded({
  emails,
  all,
  configured,
  siteUrl,
  wording,
}: {
  emails: OutboxEmail[];
  all: boolean;
  configured: boolean;
  siteUrl: string;
  wording: Record<string, CurrentWording>;
}) {
  const shown = all ? emails : emails.slice(0, FIRST);
  const counts = (Object.keys(STATUS) as OutboxEmail["status"][])
    .map((s) => [s, emails.filter((e) => e.status === s).length] as const)
    .filter(([, n]) => n > 0);
  return (
    <section>
      <h2 className={heading}>Recorded emails</h2>
      {emails.length === 0 ? (
        <p className="text-sm text-muted">None yet.</p>
      ) : (
        <>
          <p className="mb-6 text-sm text-muted">
            {counts.map(([s, n]) => `${n} ${STATUS[s].toLowerCase()}`).join(" · ")}. Open a line to see the email and
            what happened to it.
          </p>
          <div className="hidden grid-cols-[9rem_minmax(0,1.5fr)_minmax(0,1fr)_10rem] gap-x-4 px-2 pb-3 text-[0.6875rem] font-medium tracking-[0.16em] text-muted uppercase md:grid">
            <span>When</span>
            <span>Email</span>
            <span>To</span>
            <span>Status</span>
          </div>
          <ul className="border-t border-ink/10 text-sm">
            {shown.map((e) => {
              const message = e.sentSubject
                ? {
                    subject: e.sentSubject,
                    text: e.sentText ?? "",
                    exact: true,
                  }
                : {
                    ...renderEmail(
                      {
                        kind: e.kind as EmailKind,
                        toName: e.toName,
                        clientName: e.clientName,
                        assessmentKind: e.assessmentKind,
                        dueOn: e.dueOn,
                      },
                      siteUrl,
                      wording[e.kind],
                    ),
                    exact: false,
                  };
              return (
                <li key={e.id} className="border-b border-ink/10">
                  <details className="group">
                    <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 px-2 py-3 hover:bg-ink/[0.03] md:grid-cols-[9rem_minmax(0,1.5fr)_minmax(0,1fr)_10rem] [&::-webkit-details-marker]:hidden">
                      <span className="text-muted md:text-ink">{when(e.createdAt)}</span>
                      <span className="order-first col-span-2 truncate md:order-none md:col-span-1">
                        <span
                          aria-hidden
                          className="mr-2 inline-block text-muted transition-transform group-open:rotate-90"
                        >
                          ›
                        </span>
                        {WORDING_NAME[e.kind]}
                        <span className="text-muted"> · {e.clientName}</span>
                      </span>
                      <span className="hidden truncate md:block">{e.toName}</span>
                      <span>
                        <StatusMark status={e.status} />
                      </span>
                    </summary>
                    <div className="grid gap-6 px-2 pt-2 pb-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:pl-[calc(9rem+1.5rem)]">
                      <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1 text-sm">
                        <dt className="text-muted">To</dt>
                        <dd className="break-all">
                          {e.toName}, {e.toEmail}
                        </dd>
                        <dt className="text-muted">About</dt>
                        <dd>
                          {e.clientName}, {kindLabel(e.assessmentKind).toLowerCase()}
                          {e.dueOn ? `, due ${longDate(e.dueOn)}` : ""}
                        </dd>
                        <dt className="text-muted">Status</dt>
                        <dd>
                          {STATUS[e.status]}
                          {e.sentAt ? `, ${when(e.sentAt)}` : ""}
                          {e.attempts > 1 ? ` (${e.attempts} attempts)` : ""}
                        </dd>
                        {e.note && (
                          <>
                            <dt className="text-muted">Note</dt>
                            <dd>{e.note}</dd>
                          </>
                        )}
                      </dl>
                      <div className="border border-ink/10 bg-panel p-4">
                        <p className="mb-3 font-bold">{message.subject}</p>
                        <p className="text-sm whitespace-pre-line">{message.text}</p>
                        {!message.exact && (
                          <p className="mt-4 text-xs text-muted">
                            {e.status === "sent"
                              ? "Sent before the platform kept a copy of each email, so this shows today’s wording."
                              : "Not sent, so this shows today’s wording."}
                          </p>
                        )}
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          {!all && emails.length > FIRST && (
            <p className="mt-4 text-sm">
              <Link href="/team/emails?all=1#recorded" className="link">
                Show all {emails.length}
              </Link>
            </p>
          )}
        </>
      )}
      {configured && (
        <div className="mt-8">
          <ResultForm action={sendWaitingEmails} submit="Send waiting emails now" className="flex flex-col gap-2">
            <span />
          </ResultForm>
        </div>
      )}
    </section>
  );
}

async function Emails({ all }: { all: boolean }) {
  const [{ emails, configured, siteUrl }, wording] = await Promise.all([listOutbox(all ? 500 : 100), loadWording()]);
  return (
    <>
      <section className="mb-14 notice text-sm">
        <p>
          {configured
            ? "Sending is on: emails go to whichever address each person has on the platform. Invented people only until the security review."
            : "Sending is not set up yet, so no email leaves the platform. Emails are still recorded below; any not sent within a day expire rather than go out late."}
        </p>
        <p className="mt-2 text-muted">Emails never contain scores or results, only a link to sign in at {siteUrl}.</p>
      </section>
      <Wording wording={wording} siteUrl={siteUrl} />
      <div id="recorded">
        <Recorded emails={emails} all={all} configured={configured} siteUrl={siteUrl} wording={wording} />
      </div>
    </>
  );
}

async function EmailsFrame({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const session = await requireAdmin();
  const { all } = await searchParams;
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <p className="eyebrow mb-4">Settings</p>
      <h1 className="mb-10 heading-1">Emails</h1>
      <Emails all={all === "1"} />
    </Frame>
  );
}

export default function EmailsPage({ searchParams }: PageProps<"/team/emails">) {
  return (
    <Suspense fallback={<Loading />}>
      <EmailsFrame searchParams={searchParams as Promise<{ all?: string }>} />
    </Suspense>
  );
}
