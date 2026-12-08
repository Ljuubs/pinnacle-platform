// The coach and therapist dashboard (Mike approved the design on 8 Dec 2026):
// the coach's own home, or an Admin looking at the same person from User
// access. Same look as the client page: full width, a white profile panel,
// cards, tags and labels, real buttons, no underlined links.

import Link from "next/link";

import { stageLine, type CardStage } from "@/lib/team/caseload.ts";
import type { Activity, CaseloadClient, ConversationSummary, Dashboard } from "@/lib/server/team.ts";

import { ReminderButton } from "../notify.tsx";
import { When } from "./when.tsx";

export function initials(name: string) {
  const words = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export const monthYear = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

type IconName = "mail" | "phone" | "arrow" | "back" | "external" | "note" | "message" | "report" | "bell" | "check" | "send" | "plus";

export function Icon({ name, className = "h-4 w-4" }: { name: IconName; className?: string }) {
  const paths: Record<IconName, string> = {
    mail: "M3 5.5h14v9H3zM3.5 6l6.5 5 6.5-5",
    phone: "M6.5 3h-2A1.5 1.5 0 0 0 3 4.6C3.3 11 9 16.7 15.4 17a1.5 1.5 0 0 0 1.6-1.5v-2l-3.5-1.5-1.8 1.8a9 9 0 0 1-4.5-4.5L9 7.5z",
    arrow: "M4 10h12M11 5l5 5-5 5",
    back: "M16 10H4M9 5l-5 5 5 5",
    external: "M8 4H4v12h12v-4M11 3h6v6M17 3l-8 8",
    note: "M5 3h7l3 3v11H5zM12 3v3h3M7.5 10h5M7.5 13h5",
    message: "M3.5 4.5h13v9h-7l-4 3v-3h-2z",
    report: "M5 17V9M10 17V4M15 17v-6",
    bell: "M10 3.5a4.5 4.5 0 0 0-4.5 4.5v3.5L4 14h12l-1.5-2.5V8A4.5 4.5 0 0 0 10 3.5zM8.5 16.5a1.5 1.5 0 0 0 3 0",
    check: "M4.5 10.5l3.5 3.5 7.5-8",
    send: "M3.5 10l13-6-4.5 13-2.5-5.5z",
    plus: "M10 4v12M4 10h12",
  };
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`${className} shrink-0`}>
      <path d={paths[name]} />
    </svg>
  );
}

export function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-ink/10 px-6 py-6 first:border-t-0 sm:px-7">
      <h2 className="eyebrow mb-4">{title}</h2>
      {children}
    </section>
  );
}

export const ROLE_NAME = { admin: "Admin", coach: "Coach / therapist" } as const;

export function StageLabel({ stage }: { stage: CardStage }) {
  const map: Record<CardStage, [string, string]> = {
    "not-sent": ["Not sent yet", "status-not-sent"],
    sent: ["Sent", "status-sent"],
    "in-progress": ["In progress", "status-sent"],
    overdue: ["Past due date", "status-overdue"],
    submitted: ["Report to release", "status-completed"],
    released: ["Report released", "status-not-sent"],
  };
  const [text, cls] = map[stage];
  return <span className={`status-label ${cls}`}>{text}</span>;
}

/** Seven dots for the seven programme steps, the same steps as the client page. */
function MiniJourney({ done }: { done: number }) {
  return (
    <div className="flex items-center" aria-label={`${done} of 7 programme steps done`}>
      {Array.from({ length: 7 }, (_, i) => (
        <span key={i} className="flex items-center">
          {i > 0 && <span className={`h-px w-5 ${i <= done - 1 ? "bg-pinnacle-violet" : i === done ? "bg-pinnacle-violet/40" : "bg-ink/15"}`} />}
          <span
            className={`block h-2.5 w-2.5 rounded-full border-[1.5px] ${
              i < done
                ? "border-pinnacle-violet bg-pinnacle-violet"
                : i === done
                  ? "border-pinnacle-violet bg-canvas shadow-[0_0_0_3px_color-mix(in_srgb,var(--pinnacle-violet)_15%,transparent)]"
                  : "border-ink/25 bg-canvas"
            }`}
          />
        </span>
      ))}
    </div>
  );
}

/** One client in the caseload, as a card. */
export function ClientCard({ c, href }: { c: CaseloadClient; href: string }) {
  return (
    <article className="client-card flex flex-col bg-panel p-6">
      <div className="mb-5 flex items-start gap-4">
        <span className="client-avatar client-avatar-small" aria-hidden>
          {initials(c.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="heading-3 !text-lg leading-tight">{c.name}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <StageLabel stage={c.stage} />
            {c.cohorts.map((name) => (
              <span key={name} className="status-label status-not-sent">
                {name}
              </span>
            ))}
          </div>
        </div>
      </div>
      <MiniJourney done={c.stepsDone} />
      <p className="mt-3 text-sm">{stageLine(c.current)}</p>
      <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-ink/10 pt-4">
        <div>
          <dt className="mb-0.5 text-xs text-muted">Last note</dt>
          <dd className="text-sm">{c.lastNoteAt ? <When iso={c.lastNoteAt} time={false} /> : "None yet"}</dd>
        </div>
        <div>
          <dt className="mb-0.5 text-xs text-muted">Messages</dt>
          <dd className="text-sm">{c.messages}</dd>
        </div>
        <div>
          <dt className="mb-0.5 text-xs text-muted">Also with</dt>
          <dd className="truncate text-sm">{c.alsoWith.length ? c.alsoWith.map(firstName).join(", ") : "No one"}</dd>
        </div>
      </dl>
      <div className="mt-auto flex flex-wrap gap-3 pt-6">
        <Link href={href} className="button-quiet gap-2">
          Open
          <Icon name="arrow" />
        </Link>
      </div>
    </article>
  );
}

/** A number and what it counts; edged in violet when it asks for action. */
function Tile({ n, label, action = false }: { n: number | string; label: string; action?: boolean }) {
  return (
    <div className={`client-panel bg-panel px-6 py-5 ${action ? "shadow-[inset_3px_0_0_var(--pinnacle-violet)]" : ""}`}>
      <p className="font-display text-4xl leading-none">{n}</p>
      <p className="mt-3 text-sm">{label}</p>
    </div>
  );
}

const ACTIVITY_ICON: Record<Activity["kind"], IconName> = {
  note: "note",
  message: "message",
  release: "report",
  reminder: "bell",
  submitted: "check",
};

const ACTIVITY_TAG: Record<Activity["kind"], string> = {
  note: "Note",
  message: "Message",
  release: "Report",
  reminder: "Reminder",
  submitted: "Assessment",
};

const kindWord = (detail: string | null) => (detail === "post" ? "post-program" : "pre-program");

/** One line of activity, in the coach's own words ("You…") or the Admin's ("Morgan…"). */
function activityText(a: Activity, own: boolean, coachFirst: string): string {
  const who = own ? "You" : coachFirst;
  const client = a.clientName ?? "a client";
  switch (a.kind) {
    case "note":
      return `${who} added a note on ${client}: ${a.detail ?? ""}`;
    case "message":
      return a.clientName ? `${a.actorName ?? "Someone"} wrote about ${client}` : `${a.actorName ?? "Someone"} wrote to ${own ? "you" : coachFirst}`;
    case "release":
      return `${who} released ${client}’s ${kindWord(a.detail)} report`;
    case "reminder":
      return `${who} sent ${client} a survey reminder`;
    case "submitted":
      return `${client} submitted the ${kindWord(a.detail)} assessment`;
  }
}

export type Filters = { cohort?: string; show?: string };

const ACTIVITY_FILTERS: [string, string, Activity["kind"][] | null][] = [
  ["all", "All", null],
  ["notes", "Notes", ["note"]],
  ["messages", "Messages", ["message"]],
  ["reports", "Reports", ["release", "submitted", "reminder"]],
];

/** A filter chip that is a link, so the choice stays in the address. */
function Chip({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={on ? "true" : undefined}
      className={`status-label !px-2.5 !py-1 !text-[0.8125rem] ${on ? "status-completed" : "status-not-sent hover:!border-ink hover:!text-ink"}`}
    >
      {children}
    </Link>
  );
}

const withParams = (base: string, f: Filters) => {
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  return q ? `${base}?${q}` : base;
};

/** Everything the coach does on the hub, most recent first. */
function ActivityPanel({ d, base, filters, clientHref }: { d: Dashboard; base: string; filters: Filters; clientHref: (id: string) => string }) {
  const coachFirst = firstName(d.person.name);
  const chosen = ACTIVITY_FILTERS.find(([key]) => key === filters.show) ?? ACTIVITY_FILTERS[0];
  const shown = d.activity.filter((a) => !chosen[2] || chosen[2].includes(a.kind)).slice(0, 12);
  return (
    <section className="client-panel bg-panel" id="activity">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 px-6 py-5 sm:px-7">
        <h2 className="heading-3">Recent activity</h2>
        <div className="flex flex-wrap gap-2">
          {ACTIVITY_FILTERS.map(([key, label]) => (
            <Chip key={key} href={`${withParams(base, { ...filters, show: key === "all" ? undefined : key })}#activity`} on={chosen[0] === key}>
              {label}
            </Chip>
          ))}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="px-6 py-8 sm:px-7">Nothing yet. Notes, messages, reminders and released reports appear here.</p>
      ) : (
        <ol>
          {shown.map((a, i) => {
            const body = (
              <>
                <span className="contact-icon">
                  <Icon name={ACTIVITY_ICON[a.kind]} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{activityText(a, d.own, coachFirst)}</p>
                  <p className="mt-1 text-xs text-muted">
                    <When iso={a.at} />
                  </p>
                </div>
                <span className="tag hidden !text-xs sm:inline-flex">{ACTIVITY_TAG[a.kind]}</span>
              </>
            );
            return (
              <li key={i} className="border-t border-ink/10 first:border-t-0">
                {a.clientId ? (
                  <Link href={clientHref(a.clientId)} className="flex items-start gap-4 px-6 py-4 transition-colors hover:bg-canvas/60 sm:px-7">
                    {body}
                  </Link>
                ) : (
                  <Link href="/team/messages" className="flex items-start gap-4 px-6 py-4 transition-colors hover:bg-canvas/60 sm:px-7">
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/** One conversation in a list: who, what about, the last message. */
export function ConversationRow({
  c,
  href,
  showUnread,
  viewerId,
  active = false,
}: {
  c: ConversationSummary;
  href: string;
  showUnread: boolean;
  viewerId: string;
  active?: boolean;
}) {
  const title = c.other ? c.other.name : (c.clientName ?? "A client");
  const lastBy = c.last.authorId === viewerId ? "You" : c.last.authorName;
  const unread = showUnread && c.unread;
  return (
    <li className={`border-t border-ink/10 first:border-t-0 ${active ? "shadow-[inset_3px_0_0_var(--pinnacle-violet)]" : ""}`}>
      <Link href={href} className="flex items-start gap-4 px-6 py-4 transition-colors hover:bg-canvas/60 sm:px-7">
        <span className="relative">
          <span className="client-avatar client-avatar-small" aria-hidden>
            {initials(title)}
          </span>
          {unread && (
            <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-panel bg-pinnacle-violet" aria-label="Unread" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className={unread ? "font-semibold" : ""}>{title}</p>
            <p className="text-xs text-muted">
              <When iso={c.last.at} />
            </p>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {c.other ? (
              <span className="status-label status-not-sent">{ROLE_NAME[c.other.role]}</span>
            ) : (
              <span className="status-label status-sent">Client conversation</span>
            )}
            <span className="status-label status-not-sent">
              {c.count} {c.count === 1 ? "message" : "messages"}
            </span>
          </div>
          <p className="mt-2 line-clamp-2 text-sm">
            <span className="text-muted">{lastBy}: </span>
            {c.last.body}
          </p>
        </div>
      </Link>
    </li>
  );
}

/** Conversations with the rest of the team, newest first. */
function MessagesPanel({ d, viewerId, clientHref }: { d: Dashboard; viewerId: string; clientHref: (id: string) => string }) {
  const unread = d.own ? d.conversations.filter((c) => c.unread).length : 0;
  const shown = d.conversations.slice(0, 6);
  return (
    <section className="client-panel bg-panel" id="messages">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 px-6 py-5 sm:px-7">
        <h2 className="heading-3 flex items-center gap-3">
          Messages
          {unread > 0 && <span className="status-label status-sent">{unread} unread</span>}
        </h2>
        {d.own ? (
          <Link href="/team/messages?new=1" className="button gap-2 !py-2.5">
            <Icon name="plus" />
            New message
          </Link>
        ) : (
          <Link href={`/team/messages?to=${d.person.userId}`} className="button gap-2 !py-2.5">
            <Icon name="message" />
            Message {firstName(d.person.name)}
          </Link>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="px-6 py-8 sm:px-7">No messages yet.</p>
      ) : (
        <ul>
          {shown.map((c) => (
            <ConversationRow
              key={c.id}
              c={c}
              viewerId={viewerId}
              showUnread={d.own}
              href={c.clientId ? `${clientHref(c.clientId)}#conversation` : `/team/messages?c=${c.id}`}
            />
          ))}
        </ul>
      )}
      {d.conversations.length > shown.length && (
        <div className="border-t border-ink/10 px-6 py-4 sm:px-7">
          <Link href="/team/messages" className="button-quiet gap-2 !py-2">
            All messages
            <Icon name="arrow" />
          </Link>
        </div>
      )}
    </section>
  );
}

/** The whole dashboard: the coach's home, or an Admin looking at the coach. */
export function CoachDashboard({ d, viewerId, base, filters }: { d: Dashboard; viewerId: string; base: string; filters: Filters }) {
  const clientHref = (id: string) => `${base}/clients/${id}`;
  const cohort = d.cohorts.includes(filters.cohort ?? "") ? filters.cohort : undefined;
  const listed = cohort ? d.clients.filter((c) => c.cohorts.includes(cohort)) : d.clients;
  const toRelease = d.clients.filter((c) => c.stage === "submitted");
  const overdue = d.clients.filter((c) => c.stage === "overdue");
  const open = d.clients.filter((c) => ["sent", "in-progress", "overdue"].includes(c.stage));
  const unread = d.conversations.filter((c) => c.unread).length;

  return (
    <>
      {!d.own && (
        <Link href="/team/accounts?tab=coaches" className="tag tag-link mb-8">
          <Icon name="back" />
          User access
        </Link>
      )}
      <header className="mb-10 flex flex-col gap-6 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-5 sm:gap-7">
          <div className="client-avatar" aria-hidden>
            {initials(d.person.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow mb-2">Coach / therapist</p>
            <h1 className="heading-1">{d.person.name}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {d.person.since && <span className="tag">With Pinnacle since {monthYear(d.person.since)}</span>}
              <span className="tag">
                {d.clients.length} {d.clients.length === 1 ? "client" : "clients"}
              </span>
              {d.person.login && (
                <span className={`status-label ${d.person.login.state === "active" ? "status-completed" : "status-sent"}`}>
                  {d.person.login.state === "active" ? "Login active" : "Invitation sent"}
                </span>
              )}
            </div>
          </div>
        </div>
        {!d.own && (
          <div className="flex flex-wrap gap-3">
            <Link href="/team/accounts?tab=coaches" className="button-quiet gap-2">
              Assign clients
              <Icon name="arrow" />
            </Link>
          </div>
        )}
      </header>

      <div className="mb-10 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
        <Tile n={d.clients.length} label="Clients" />
        <Tile n={toRelease.length} label="Reports to release" action={toRelease.length > 0} />
        <Tile n={open.length} label="Surveys open" />
        {d.own ? (
          <Tile n={unread} label="Unread messages" action={unread > 0} />
        ) : (
          <Tile n={overdue.length} label="Past due date" action={overdue.length > 0} />
        )}
      </div>

      <div className="grid gap-8 xl:grid-cols-[25rem_minmax(0,1fr)] xl:gap-10 2xl:grid-cols-[27rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8 xl:gap-10">
          <aside className="client-panel bg-panel">
            <PanelSection title="Contact">
              <div className="flex items-center gap-3">
                <span className="contact-icon">
                  <Icon name="mail" />
                </span>
                <span className="break-all">{d.person.email}</span>
              </div>
            </PanelSection>
            <PanelSection title={d.cohorts.length === 1 ? "Cohort" : "Cohorts"}>
              {d.cohorts.length === 0 ? (
                <p className="text-sm text-muted">No cohorts yet</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {d.cohorts.map((c) => (
                    <span key={c} className="tag">
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </PanelSection>
            <PanelSection title="With Pinnacle">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
                {(
                  [
                    [d.totals.clients, "Clients"],
                    [d.totals.reportsReleased, "Reports released"],
                    [d.totals.notes, "Notes written"],
                    [d.totals.messages, "Messages sent"],
                  ] as const
                ).map(([n, l]) => (
                  <div key={l} className="flex flex-col-reverse">
                    <dt className="mt-1.5 text-xs text-muted">{l}</dt>
                    <dd className="font-display text-2xl leading-none">{n}</dd>
                  </div>
                ))}
              </dl>
            </PanelSection>
            {d.person.login && (
              <PanelSection title="Login">
                <div className="mb-5 flex flex-wrap gap-2">
                  <span className={`status-label ${d.person.login.state === "active" ? "status-completed" : "status-sent"}`}>
                    {d.person.login.state === "active" ? "Login active" : "Invitation sent"}
                  </span>
                  <span className={`status-label ${d.person.login.twoFactor ? "status-sent" : "status-not-sent"}`}>
                    Two-factor {d.person.login.twoFactor ? "on" : "off"}
                  </span>
                </div>
                <Link href={`/team/accounts/${d.person.userId}`} className="button-quiet gap-2">
                  Manage login
                  <Icon name="arrow" />
                </Link>
              </PanelSection>
            )}
          </aside>
          <MessagesPanel d={d} viewerId={viewerId} clientHref={clientHref} />
        </div>

        <div className="order-first flex min-w-0 flex-col gap-10 xl:order-none">
          {(toRelease.length > 0 || overdue.length > 0) && (
            <section>
              <h2 className="heading-2 mb-6">Needs attention</h2>
              <ul className="client-panel bg-panel">
                {toRelease.map((c) => (
                  <li key={c.id} className="flex flex-col gap-4 border-t border-ink/10 px-6 py-5 first:border-t-0 sm:flex-row sm:items-center sm:px-7">
                    <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center">
                      <span className="client-avatar client-avatar-small" aria-hidden>
                        {initials(c.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p>
                          {c.name} submitted the {c.current?.kind === "post" ? "post-program" : "pre-program"} assessment
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <StageLabel stage={c.stage} />
                          {c.current?.submittedAt && (
                            <span className="status-label status-not-sent">
                              <When iso={c.current.submittedAt} />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <Link href={clientHref(c.id)} className="button gap-2 self-start sm:self-auto">
                      Review and release
                      <Icon name="arrow" />
                    </Link>
                  </li>
                ))}
                {overdue.map((c) => (
                  <li key={c.id} className="flex flex-col gap-4 border-t border-ink/10 px-6 py-5 first:border-t-0 sm:flex-row sm:items-center sm:px-7">
                    <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center">
                      <span className="client-avatar client-avatar-small" aria-hidden>
                        {initials(c.name)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p>
                          {c.name}’s {c.current?.kind === "post" ? "post-program" : "pre-program"} survey is past its due date
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <StageLabel stage={c.stage} />
                          <span className="status-label status-not-sent">
                            {c.current?.answered ?? 0} of {c.current?.total ?? 70} answered
                          </span>
                        </div>
                      </div>
                    </div>
                    {c.current && (
                      <div className="self-start sm:self-auto">
                        <ReminderButton
                          assessmentId={c.current.id}
                          lastInvitedAt={c.current.lastInvitedAt}
                          lastRemindedAt={c.current.lastRemindedAt}
                          back={base}
                          look="quiet"
                          withNote={false}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <h2 className="heading-2">Clients</h2>
              {d.cohorts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Chip href={withParams(base, { ...filters, cohort: undefined })} on={!cohort}>
                    All {d.clients.length}
                  </Chip>
                  {d.cohorts.map((c) => (
                    <Chip key={c} href={withParams(base, { ...filters, cohort: c })} on={cohort === c}>
                      {c}
                    </Chip>
                  ))}
                </div>
              )}
            </div>
            {d.clients.length === 0 ? (
              <div className="border border-dashed border-ink/20 p-8">
                {d.own ? "No clients yet. An Admin assigns clients to you from User access." : `No clients assigned to ${firstName(d.person.name)} yet.`}
              </div>
            ) : (
              <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
                {listed.map((c) => (
                  <ClientCard key={c.id} c={c} href={clientHref(c.id)} />
                ))}
              </div>
            )}
          </section>
          <ActivityPanel d={d} base={base} filters={filters} clientHref={clientHref} />
        </div>
      </div>
    </>
  );
}
