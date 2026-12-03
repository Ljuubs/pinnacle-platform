// Admins only: the notification emails. Whether sending is set up, the
// template library (built-in emails and emails Admins add, each opening to
// its own page), the merge tags, and every email recorded, one line each,
// opening to show what it said and what happened.

import Link from "next/link";
import { Suspense } from "react";

import {
  BUILT_IN_GROUPS,
  BUILT_IN_NAME,
  DATA_TAGS,
  renderEmail,
  recipientsOf,
  sampleEmail,
  type BuiltInKind,
  type EmailKind,
} from "@/lib/email/templates.ts";
import { listOutbox, type OutboxEmail } from "@/lib/server/email.ts";
import { loadLibrary, type Library, type LibraryEmail } from "@/lib/server/library.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { kindLabel, longDate } from "../../format.ts";
import { Frame, Loading } from "../../frame.tsx";
import { sendWaitingEmails } from "../actions.ts";
import { ResultForm } from "../forms.tsx";
import { teamLinks } from "../nav.ts";
import { MergeTags } from "./merge-tags.tsx";
import { RowActions } from "./row-actions.tsx";

export const metadata = { title: "Emails · Pinnacle" };

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";

/** How many recorded emails a page can show; the first is the default. */
const PER_PAGE = [20, 50, 100] as const;

interface Paging {
  page: number;
  perPage: number;
  total: number;
  counts: Partial<Record<OutboxEmail["status"], number>>;
}

const pageLink = (page: number, perPage: number) =>
  `/team/emails?${new URLSearchParams({ ...(page > 1 ? { page: String(page) } : {}), ...(perPage !== PER_PAGE[0] ? { per: String(perPage) } : {}) })}#recorded`;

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

function LibraryRow({ email, siteUrl, custom }: { email: LibraryEmail; siteUrl: string; custom: Library["tags"] }) {
  const builtIn = email.context !== "custom";
  let subject: string;
  try {
    subject = sampleEmail(email.context, email, siteUrl, custom).subject;
  } catch {
    subject = email.subject;
  }
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-ink/10 py-1 text-sm sm:grid-cols-[13rem_minmax(0,1fr)_6rem_auto] sm:px-2">
      <Link
        href={`/team/emails/${email.id}`}
        className="link min-w-0 truncate"
        title={builtIn ? `To: ${recipientsOf(email.context)}` : "Sent by hand to the cohort members you choose"}
      >
        {email.name}
      </Link>
      <span className="order-last col-span-2 min-w-0 truncate text-muted sm:order-none sm:col-span-1">{subject}</span>
      <span className="hidden text-xs whitespace-nowrap text-muted sm:block">
        {email.edited ? `${builtIn ? "Changed" : "Saved"} ${shortDay(email.edited.at)}` : ""}
      </span>
      <RowActions id={email.id} name={email.name} builtIn={builtIn} edited={!!email.edited} />
    </li>
  );
}

function TemplateLibrary({ library, siteUrl }: { library: Library; siteUrl: string }) {
  return (
    <section className="mb-16">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4 border-b border-ink/15 pb-3">
        <h2 className="heading-2">Template library</h2>
        <Link href="/team/emails/new" className="button">
          New email
        </Link>
      </div>
      <p className="mb-8 text-sm text-muted">
        The pencil opens an email to change it; point at a name to see who receives it. Built-in emails cannot be
        deleted; once changed, their bin restores the original wording. Emails you add are sent by hand from their own
        page.
      </p>
      <div className="flex flex-col gap-6">
        {BUILT_IN_GROUPS.map((group) => (
          <div key={group.title}>
            <h3 className="eyebrow mb-2">{group.title}</h3>
            <ul className="border-t border-ink/10">
              {group.kinds.map((kind: BuiltInKind) => (
                <LibraryRow key={kind} email={library.builtIn[kind]} siteUrl={siteUrl} custom={library.tags} />
              ))}
            </ul>
          </div>
        ))}
        <div>
          <h3 className="eyebrow mb-2">Added emails</h3>
          {library.added.length === 0 ? (
            <p className="border-t border-ink/10 pt-4 text-sm text-muted">
              None yet.{" "}
              <Link href="/team/emails/new" className="link">
                Write the first one
              </Link>
              .
            </p>
          ) : (
            <ul className="border-t border-ink/10">
              {library.added.map((e) => (
                <LibraryRow key={e.id} email={e} siteUrl={siteUrl} custom={library.tags} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

function MergeTagSection({ library }: { library: Library }) {
  return (
    <section id="merge-tags" className="mb-16 scroll-mt-8">
      <h2 className={heading}>Merge tags</h2>
      <p className="mb-8 text-sm text-muted">
        A merge tag is a name in curly brackets, such as {"{first name}"}, that is swapped for real text when an email
        is sent. There are two kinds. The platform&rsquo;s own merge tags fill in each person&rsquo;s details from their
        record, so they differ for every recipient. Your merge tags are shortcuts for text you type once and reuse, such
        as a booking link; they read the same for everyone.
      </p>
      <details className="group mb-8">
        <summary className="eyebrow mb-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <span aria-hidden className="mr-2 inline-block transition-transform group-open:rotate-90">
            ›
          </span>
          Filled in by the platform ({DATA_TAGS.length})
        </summary>
        <ul className="border-t border-ink/10">
          {DATA_TAGS.map((d) => (
            <li
              key={d.tag}
              className="grid gap-1 border-b border-ink/10 py-1.5 text-sm sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-2 sm:px-2"
            >
              <span className="merge-tag-chip self-start justify-self-start">{`{${d.tag}}`}</span>
              <span className="text-muted">{d.meaning}</span>
            </li>
          ))}
        </ul>
      </details>
      <h3 className="eyebrow mb-2">Your merge tags</h3>
      <ol className="mb-6 flex max-w-[72ch] list-decimal flex-col gap-1 pl-5 text-sm text-muted">
        <li>
          Under <span className="text-ink">New merge tag</span>, type a short name, for example{" "}
          <span className="text-ink">booking link</span>.
        </li>
        <li>
          Under <span className="text-ink">Stands for</span>, type the text it becomes, for example the web address of
          your booking page.
        </li>
        <li>
          Press <span className="text-ink">Add</span>. {"{booking link}"} now appears in the list of merge tags beside
          every email.
        </li>
        <li>
          In an email, put your cursor where the text belongs and click {"{booking link}"}. When the email is sent, the
          tag is replaced by your text.
        </li>
      </ol>
      <p className="mb-6 max-w-[72ch] text-sm text-muted">
        To change the text later, edit it below and press Save: every email using the tag picks up the new text. Details
        that differ for each person (their name, cohort, dates) come only from the platform&rsquo;s merge tags.
      </p>
      <MergeTags tags={library.tags.map((t) => ({ name: t.name, value: t.value }))} />
    </section>
  );
}

function Pages({ page, perPage, total }: Paging) {
  const last = Math.max(1, Math.ceil(total / perPage));
  const first = Math.min((page - 1) * perPage + 1, total);
  return (
    <nav
      aria-label="Recorded email pages"
      className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm"
    >
      <span className="text-muted">
        {first}–{Math.min(page * perPage, total)} of {total}
      </span>
      <span className="flex items-center gap-4">
        {page > 1 ? (
          <Link href={pageLink(page - 1, perPage)} className="link">
            ← Newer
          </Link>
        ) : (
          <span className="text-muted/50">← Newer</span>
        )}
        <span className="text-muted">
          Page {page} of {last}
        </span>
        {page < last ? (
          <Link href={pageLink(page + 1, perPage)} className="link">
            Older →
          </Link>
        ) : (
          <span className="text-muted/50">Older →</span>
        )}
      </span>
      <span className="flex items-center gap-3 text-muted">
        Show
        {PER_PAGE.map((n) =>
          n === perPage ? (
            <span key={n} className="text-ink underline underline-offset-4" aria-current="true">
              {n}
            </span>
          ) : (
            <Link key={n} href={pageLink(1, n)} className="hover:text-ink">
              {n}
            </Link>
          ),
        )}
        a page
      </span>
    </nav>
  );
}

function Recorded({
  emails,
  paging,
  configured,
  siteUrl,
  library,
}: {
  emails: OutboxEmail[];
  paging: Paging;
  configured: boolean;
  siteUrl: string;
  library: Library;
}) {
  const shown = emails;
  const counts = (Object.keys(STATUS) as OutboxEmail["status"][])
    .map((s) => [s, paging.counts[s] ?? 0] as const)
    .filter(([, n]) => n > 0);
  return (
    <section>
      <h2 className={heading}>Recorded emails</h2>
      {paging.total === 0 ? (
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
              const message =
                e.sentSubject || e.kind === "custom"
                  ? {
                      subject: e.sentSubject ?? "",
                      text: e.sentText ?? "",
                      exact: true,
                    }
                  : {
                      ...renderEmail(
                        {
                          kind: e.kind as EmailKind,
                          toName: e.toName,
                          clientName: e.clientName,
                          assessmentKind: e.assessmentKind ?? "pre",
                          dueOn: e.dueOn,
                        },
                        siteUrl,
                        library.builtIn[e.kind as EmailKind],
                        library.tags,
                      ),
                      exact: false,
                    };
              return (
                <li key={e.id} className="border-b border-ink/10">
                  <details className="group">
                    <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 px-2 py-1.5 hover:bg-ink/[0.03] md:grid-cols-[9rem_minmax(0,1.5fr)_minmax(0,1fr)_10rem] [&::-webkit-details-marker]:hidden">
                      <span className="text-muted md:text-ink">{when(e.createdAt)}</span>
                      <span className="order-first col-span-2 truncate md:order-none md:col-span-1">
                        <span
                          aria-hidden
                          className="mr-2 inline-block text-muted transition-transform group-open:rotate-90"
                        >
                          ›
                        </span>
                        {e.kind === "custom" ? (e.templateName ?? "Added email") : BUILT_IN_NAME[e.kind]}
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
                          {e.clientName}
                          {e.assessmentKind ? `, ${kindLabel(e.assessmentKind).toLowerCase()}` : ""}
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
          <Pages {...paging} />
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

const DONE: Record<string, string> = {
  restored: "The original wording is back.",
  deleted: "The email was deleted from the library. Copies already sent stay below.",
};

async function Emails({ page, perPage, done }: { page: number; perPage: number; done?: string }) {
  const [{ emails, total, counts, configured, siteUrl }, library] = await Promise.all([
    listOutbox(page, perPage),
    loadLibrary(),
  ]);
  return (
    <>
      {done && DONE[done] && (
        <p role="status" className="mb-8 notice text-sm">
          {DONE[done]}
        </p>
      )}
      <section className="mb-14 notice text-sm">
        <p>
          {configured
            ? "Sending is on: emails go to whichever address each person has on the platform. Invented people only until the security review."
            : "Sending is not set up yet, so no email leaves the platform. Emails are still recorded below; any not sent within a day expire rather than go out late."}
        </p>
        <p className="mt-2 text-muted">Emails never contain scores or results, only a link to sign in at {siteUrl}.</p>
      </section>
      <TemplateLibrary library={library} siteUrl={siteUrl} />
      <MergeTagSection library={library} />
      <div id="recorded">
        <Recorded
          emails={emails}
          paging={{ page, perPage, total, counts }}
          configured={configured}
          siteUrl={siteUrl}
          library={library}
        />
      </div>
    </>
  );
}

type Search = { page?: string; per?: string; done?: string };

async function EmailsFrame({ searchParams }: { searchParams: Promise<Search> }) {
  const session = await requireAdmin();
  const { page, per, done } = await searchParams;
  const perPage = PER_PAGE.find((n) => String(n) === per) ?? PER_PAGE[0];
  const pageNumber = Math.min(Math.max(1, Number.parseInt(page ?? "1", 10) || 1), 10000);
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <p className="eyebrow mb-4">Settings</p>
      <h1 className="mb-10 heading-1">Emails</h1>
      <Emails page={pageNumber} perPage={perPage} done={done} />
    </Frame>
  );
}

export default function EmailsPage({ searchParams }: PageProps<"/team/emails">) {
  return (
    <Suspense fallback={<Loading />}>
      <EmailsFrame searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
