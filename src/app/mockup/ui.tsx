// The coach and therapist dashboard mock-up (8 Dec 2026): pieces shared by
// the coach's own view and an Admin's view of the same person. Same look as
// the client page: full width, a white profile panel, cards, tags and labels,
// real buttons, no underlined links.

import Link from "next/link";

import type { NavLink } from "../nav-links.tsx";
import {
  ACTIVITY,
  CLIENTS,
  COACH,
  CONVERSATIONS,
  type Activity,
  type MockClient,
  type Stage,
} from "./data.ts";

export const coachLinks: NavLink[] = [
  { href: "/mockup/coach", label: "Dashboard", group: "Program" },
  { href: "/mockup/coach-clients", label: "Clients", group: "Program" },
  { href: "/mockup/coach-messages", label: "Messages", group: "Program" },
];

export const adminLinks: NavLink[] = [
  { href: "/mockup/clients", label: "Clients", group: "Program" },
  { href: "/mockup/cohorts", label: "Cohorts", group: "Program" },
  { href: "/mockup/analytics", label: "Analytics", group: "Program" },
  { href: "/mockup/content", label: "Assessment content", group: "Settings" },
  { href: "/mockup/admin", label: "User access", group: "Settings" },
  { href: "/mockup/emails", label: "Emails", group: "Settings" },
];

export function initials(name: string) {
  const w = name.trim().split(/\s+/);
  return (w[0][0] + w[w.length - 1][0]).toUpperCase();
}

type IconName = "mail" | "phone" | "arrow" | "external" | "note" | "message" | "report" | "bell" | "check" | "send" | "plus";

export function Icon({ name, className = "h-4 w-4" }: { name: IconName; className?: string }) {
  const paths: Record<IconName, string> = {
    mail: "M3 5.5h14v9H3zM3.5 6l6.5 5 6.5-5",
    phone: "M6.5 3h-2A1.5 1.5 0 0 0 3 4.6C3.3 11 9 16.7 15.4 17a1.5 1.5 0 0 0 1.6-1.5v-2l-3.5-1.5-1.8 1.8a9 9 0 0 1-4.5-4.5L9 7.5z",
    arrow: "M4 10h12M11 5l5 5-5 5",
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

export function StageLabel({ stage }: { stage: Stage }) {
  const map: Record<Stage, [string, string]> = {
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

const STEP_NAMES = [
  "Joined",
  "Pre-program sent",
  "Pre-program submitted",
  "Pre-program report released",
  "Post-program sent",
  "Post-program submitted",
  "Post-program report released",
];

function stageLine(c: MockClient) {
  switch (c.stage) {
    case "submitted":
      return `${c.kind} submitted`;
    case "in-progress":
    case "overdue":
      return `${c.kind}: ${c.answered} of 70 answered`;
    case "sent":
      return `${c.kind} sent, not started`;
    default:
      return STEP_NAMES[c.stepsDone - 1];
  }
}

/** One client in the caseload, as a card. */
export function ClientCard({ c, href }: { c: MockClient; href: string }) {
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
            <span className="status-label status-not-sent">{c.cohort}</span>
          </div>
        </div>
      </div>
      <MiniJourney done={c.stepsDone} />
      <p className="mt-3 text-sm">{stageLine(c)}</p>
      <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-ink/10 pt-4">
        <div>
          <dt className="mb-0.5 text-xs text-muted">Last note</dt>
          <dd className="text-sm">{c.lastNote}</dd>
        </div>
        <div>
          <dt className="mb-0.5 text-xs text-muted">Messages</dt>
          <dd className="text-sm">{c.messages}</dd>
        </div>
        <div>
          <dt className="mb-0.5 text-xs text-muted">Also with</dt>
          <dd className="truncate text-sm">{c.alsoWith?.split(" ")[0] ?? "No one"}</dd>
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

/** A number and what it counts. */
function Tile({ n, label, action = false }: { n: number | string; label: string; action?: boolean }) {
  return (
    <div className={`client-panel bg-panel px-6 py-5 ${action ? "shadow-[inset_3px_0_0_var(--pinnacle-violet)]" : ""}`}>
      <p className="font-display text-4xl leading-none">{n}</p>
      <p className="mt-3 text-sm">{label}</p>
    </div>
  );
}

const ACTIVITY_ICON: Record<Activity["kind"], IconName> = {
  Note: "note",
  Message: "message",
  Report: "report",
  Reminder: "bell",
  Assessment: "check",
};

/** Everything the coach does on the hub, most recent first. */
function ActivityPanel({ viewer }: { viewer: "coach" | "admin" }) {
  return (
    <section className="client-panel flex-1 bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 px-6 py-5 sm:px-7">
        <h2 className="heading-3">Recent activity</h2>
        <div className="flex flex-wrap gap-2">
          {["All", "Notes", "Messages", "Reports"].map((f, i) => (
            <span key={f} className={`status-label !px-2.5 !py-1 !text-[0.8125rem] ${i === 0 ? "status-completed" : "status-not-sent"}`}>
              {f}
            </span>
          ))}
        </div>
      </div>
      <ol>
        {ACTIVITY.map((a, i) => (
          <li key={i} className="flex items-start gap-4 border-t border-ink/10 px-6 py-4 first:border-t-0 sm:px-7">
            <span className="contact-icon">
              <Icon name={ACTIVITY_ICON[a.kind]} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm">{viewer === "coach" ? a.text : a.text.replace(/^You /, "Morgan ").replace(" your ", " their ").replace(" to you ", " to Morgan ")}</p>
              <p className="mt-1 text-xs text-muted">{a.when}</p>
            </div>
            <span className="tag hidden !text-xs sm:inline-flex">{a.kind}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Conversations with the rest of the team, unread first. */
export function MessagesPanel({ viewer }: { viewer: "coach" | "admin" }) {
  const unread = CONVERSATIONS.filter((c) => c.unread).length;
  return (
    <section className="client-panel flex-1 bg-panel" id="messages">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 px-6 py-5 sm:px-7">
        <h2 className="heading-3 flex items-center gap-3">
          Messages
          {viewer === "coach" && unread > 0 && <span className="status-label status-sent">{unread} unread</span>}
        </h2>
        {viewer === "coach" ? (
          <button type="button" className="button gap-2 !py-2.5">
            <Icon name="plus" />
            New message
          </button>
        ) : (
          <button type="button" className="button gap-2 !py-2.5">
            <Icon name="message" />
            Message Morgan
          </button>
        )}
      </div>
      <ul>
        {CONVERSATIONS.map((c, i) => (
          <li key={i} className="border-t border-ink/10 first:border-t-0">
            <Link href={`/mockup/${viewer}/clients/avery#conversation`} className="flex items-start gap-4 px-6 py-4 transition-colors hover:bg-canvas/60 sm:px-7">
              <span className="relative">
                <span className="client-avatar client-avatar-small" aria-hidden>
                  {initials(c.with)}
                </span>
                {viewer === "coach" && c.unread && (
                  <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-panel bg-pinnacle-violet" aria-label="Unread" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className={viewer === "coach" && c.unread ? "font-semibold" : ""}>{c.with}</p>
                  <p className="text-xs text-muted">{c.when}</p>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <span className="status-label status-not-sent">{c.role}</span>
                  {c.about && <span className="status-label status-sent">{c.about}</span>}
                </div>
                <p className="mt-2 line-clamp-2 text-sm">{c.last}</p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The whole dashboard: the coach's home, or an Admin looking at the coach. */
export function CoachDashboard({ viewer }: { viewer: "coach" | "admin" }) {
  const toRelease = CLIENTS.filter((c) => c.stage === "submitted");
  const overdue = CLIENTS.filter((c) => c.stage === "overdue");
  const open = CLIENTS.filter((c) => ["sent", "in-progress", "overdue"].includes(c.stage));
  const unread = CONVERSATIONS.filter((c) => c.unread).length;
  const clientHref = (c: MockClient) => (viewer === "coach" ? `/mockup/coach/clients/${c.slug}` : `/mockup/admin/clients/${c.slug}`);

  return (
    <>
      <header className="mb-10 flex flex-col gap-6 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-5 sm:gap-7">
          <div className="client-avatar" aria-hidden>
            {initials(COACH.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow mb-2">{COACH.role}</p>
            <h1 className="heading-1">{COACH.name}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="tag">With Pinnacle since {COACH.since}</span>
              <span className="tag">{CLIENTS.length} clients</span>
              {viewer === "admin" && <span className="status-label status-completed">Login active</span>}
            </div>
          </div>
        </div>
        {viewer === "admin" && (
          <div className="flex flex-wrap gap-3">
            <Link href="/mockup/admin" className="button-quiet gap-2">
              Assign clients
              <Icon name="arrow" />
            </Link>
          </div>
        )}
      </header>

      <div className="mb-10 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
        <Tile n={CLIENTS.length} label="Clients" />
        <Tile n={toRelease.length} label="Reports to release" action={toRelease.length > 0} />
        <Tile n={open.length} label="Surveys open" />
        {viewer === "coach" ? <Tile n={unread} label="Unread messages" action={unread > 0} /> : <Tile n={overdue.length} label="Past due date" action={overdue.length > 0} />}
      </div>

      <div className="grid gap-8 xl:grid-cols-[25rem_minmax(0,1fr)] xl:gap-10 2xl:grid-cols-[27rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8 xl:gap-10">
        <aside className="client-panel bg-panel">
          <PanelSection title="Contact">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="contact-icon">
                  <Icon name="mail" />
                </span>
                <span className="break-all">{COACH.email}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="contact-icon">
                  <Icon name="phone" />
                </span>
                <span>{COACH.phone}</span>
              </div>
            </div>
          </PanelSection>
          <PanelSection title="Cohorts">
            <div className="flex flex-wrap gap-2">
              {COACH.cohorts.map((c) => (
                <span key={c} className="tag tag-link">
                  {c}
                  <Icon name="arrow" />
                </span>
              ))}
            </div>
          </PanelSection>
          <PanelSection title="With Pinnacle">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5">
              {[
                ["11", "Clients so far"],
                ["7", "Reports released"],
                ["24", "Notes written"],
                ["58", "Messages"],
              ].map(([n, l]) => (
                <div key={l}>
                  <dd className="font-display text-2xl leading-none">{n}</dd>
                  <dt className="mt-1.5 text-xs text-muted">{l}</dt>
                </div>
              ))}
            </dl>
          </PanelSection>
          {viewer === "admin" && (
            <PanelSection title="Login">
              <div className="mb-5 flex flex-wrap gap-2">
                <span className="status-label status-completed">Login active</span>
                <span className="status-label status-sent">Two-factor on</span>
              </div>
              <Link href="/mockup/admin" className="button-quiet gap-2">
                Manage login
                <Icon name="arrow" />
              </Link>
            </PanelSection>
          )}
        </aside>
        <MessagesPanel viewer={viewer} />
        </div>

        <div className="order-first flex min-w-0 flex-col gap-10 xl:order-none">
          {(toRelease.length > 0 || overdue.length > 0) && (
            <section>
              <h2 className="heading-2 mb-6">Needs attention</h2>
              <ul className="client-panel bg-panel">
                {toRelease.map((c) => (
                  <li key={c.slug} className="flex flex-col gap-4 border-t border-ink/10 px-6 py-5 first:border-t-0 sm:flex-row sm:items-center sm:px-7">
                    <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center">
                    <span className="client-avatar client-avatar-small" aria-hidden>
                      {initials(c.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p>{c.name} submitted the {c.kind.toLowerCase()} assessment</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <StageLabel stage={c.stage} />
                        <span className="status-label status-not-sent">Today, 9:40 AM</span>
                      </div>
                    </div>
                    </div>
                    <Link href={clientHref(c)} className="button gap-2 self-start sm:self-auto">
                      Review and release
                      <Icon name="arrow" />
                    </Link>
                  </li>
                ))}
                {overdue.map((c) => (
                  <li key={c.slug} className="flex flex-col gap-4 border-t border-ink/10 px-6 py-5 first:border-t-0 sm:flex-row sm:items-center sm:px-7">
                    <div className="flex min-w-0 flex-1 items-start gap-4 sm:items-center">
                    <span className="client-avatar client-avatar-small" aria-hidden>
                      {initials(c.name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p>{c.name}’s {c.kind.toLowerCase()} survey is past its due date</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <StageLabel stage={c.stage} />
                        <span className="status-label status-not-sent">{c.answered} of 70 answered</span>
                      </div>
                    </div>
                    </div>
                    <button type="button" className="button-quiet self-start sm:self-auto">
                      Send reminder
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <h2 className="heading-2">Clients</h2>
              <div className="flex flex-wrap gap-2">
                <span className="status-label status-completed !px-2.5 !py-1 !text-[0.8125rem]">All {CLIENTS.length}</span>
                {COACH.cohorts.map((c) => (
                  <span key={c} className="status-label status-not-sent !px-2.5 !py-1 !text-[0.8125rem]">
                    {c}
                  </span>
                ))}
              </div>
            </div>
            <div className="grid gap-5 lg:grid-cols-2 2xl:grid-cols-3">
              {CLIENTS.map((c) => (
                <ClientCard key={c.slug} c={c} href={clientHref(c)} />
              ))}
            </div>
          </section>
          <ActivityPanel viewer={viewer} />
        </div>
      </div>
    </>
  );
}
