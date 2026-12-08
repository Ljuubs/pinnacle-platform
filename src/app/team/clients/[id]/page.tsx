// The client page: everything about one client in one place.
//
// Laid out across the whole screen (Mike, 8 Dec 2026): the client's profile
// in a column on the left (contact details, cohort, coaches, login), and
// their assessments on the right, pre-program then post-program, as cards
// with a progress ring. Name, email and phone are edited where they stand.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getClientHub, NotFoundError, type ClientHub } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { deleteClient, inviteClient } from "../../actions.ts";
import { DialogButton } from "../../dialog-button.tsx";
import { ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { ReleaseButton, ReminderButton } from "../../notify.tsx";
import { InlineField } from "./inline-field.tsx";

export const metadata = { title: "Client · Pinnacle" };

const HELD = "the invitation email was not sent. Open “Manage login” to see why and send it again.";
const DONE: Record<string, string> = {
  added: "Client added.",
  "added-invited": "Client added, and a login invitation emailed to them.",
  "added-invite-held": `Client added and their login created, but ${HELD}`,
  "invite-failed": "Client added, but no login was created. Use “Send login invitation” to see why.",
  invited: "Login invitation emailed.",
  "invite-held": `Login created, but ${HELD}`,
};

type Assessment = ClientHub["assessments"][number];

const monthYear = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

// ---------------------------------------------------------------- small pieces

function Icon({ name }: { name: "mail" | "phone" | "arrow" | "external" }) {
  const paths = {
    mail: "M3 5.5h14v9H3zM3.5 6l6.5 5 6.5-5",
    phone: "M6.5 3h-2A1.5 1.5 0 0 0 3 4.6C3.3 11 9 16.7 15.4 17a1.5 1.5 0 0 0 1.6-1.5v-2l-3.5-1.5-1.8 1.8a9 9 0 0 1-4.5-4.5L9 7.5z",
    arrow: "M4 10h12M11 5l5 5-5 5",
    external: "M8 4H4v12h12v-4M11 3h6v6M17 3l-8 8",
  } as const;
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-4 w-4 shrink-0">
      <path d={paths[name]} />
    </svg>
  );
}

/** A section of the profile panel: a small capitals title, then its content. */
function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-ink/10 px-6 py-6 first:border-t-0 sm:px-7">
      <h2 className="eyebrow mb-4">{title}</h2>
      {children}
    </section>
  );
}

/** The ring that shows how far through the survey the client is. */
function ProgressRing({ a }: { a: Assessment }) {
  const size = 96;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const share = a.submitted ? 1 : a.total ? a.answered / a.total : 0;
  return (
    <div className="relative grid h-24 w-24 shrink-0 place-items-center">
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={1}
          className="text-ink/20"
        />
        {share > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--pinnacle-violet)"
            strokeWidth={stroke}
            strokeDasharray={`${share * length} ${length}`}
            strokeLinecap={share < 1 ? "round" : "butt"}
          />
        )}
      </svg>
      {a.submitted ? (
        <span className="grid h-11 w-11 place-items-center rounded-full bg-pinnacle-violet text-white">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-5 w-5">
            <path d="M4.5 10.5l3.5 3.5 7.5-8" />
          </svg>
        </span>
      ) : (
        <span className="text-center leading-none">
          <span className="font-display text-2xl">{a.answered}</span>
          <span className="block pt-1 text-[0.6875rem] text-muted">of {a.total}</span>
        </span>
      )}
    </div>
  );
}

function StageLabel({ a }: { a: Assessment | null }) {
  if (!a) return <span className="status-label status-not-sent">Not sent yet</span>;
  if (a.submitted) return <span className="status-label status-completed">Completed</span>;
  if (a.overdue) return <span className="status-label status-overdue">Past due date</span>;
  if (a.stage === "in-progress") return <span className="status-label status-sent">In progress</span>;
  return <span className="status-label status-sent">Sent</span>;
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="mb-0.5 text-xs text-muted">{label}</dt>
      <dd className="text-sm whitespace-nowrap">{value}</dd>
    </div>
  );
}

/** One assessment (or the place for one not sent yet), as a card. */
function AssessmentCard({ kind, a, hub }: { kind: "pre" | "post"; a: Assessment | null; hub: ClientHub }) {
  const back = `/team/clients/${hub.id}`;
  const isAdmin = hub.login !== undefined;
  const canRelease = isAdmin && hub.login !== null;

  if (!a) {
    return (
      <article className="border border-dashed border-ink/25 p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <h3 className="heading-3">{kindLabel(kind)}</h3>
          <StageLabel a={null} />
        </div>
      </article>
    );
  }

  const headline = a.submitted
    ? { small: "Submitted", big: shortDate(a.submittedAt ?? a.sentAt) }
    : a.stage === "in-progress"
      ? { small: "Answered", big: `${a.answered} of ${a.total}` }
      : { small: "Not started", big: "Awaiting answers" };

  return (
    <article className="client-card @container flex flex-col bg-panel p-6 sm:p-7">
      <div className="mb-6 flex items-start justify-between gap-4">
        <h3 className="heading-3">{kindLabel(kind)}</h3>
        <StageLabel a={a} />
      </div>

      <div className="flex flex-col gap-6 @lg:flex-row @lg:items-center @lg:gap-8">
        <div className="flex items-center gap-5">
          <ProgressRing a={a} />
          <div>
            <p className="text-xs text-muted">{headline.small}</p>
            <p className="font-display text-xl leading-tight whitespace-nowrap">{headline.big}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-ink/10 pt-5 @lg:ml-auto @lg:border-t-0 @lg:border-l @lg:pt-0 @lg:pl-8">
          <Fact label="Sent" value={shortDate(a.sentAt)} />
          {!a.submitted && a.dueOn && <Fact label="Due" value={shortDate(a.dueOn)} />}
          {!a.submitted && a.lastSavedAt && <Fact label="Last answer" value={shortDate(a.lastSavedAt)} />}
          {!a.submitted && (a.lastRemindedAt || a.lastInvitedAt) && (
            <Fact label={a.lastRemindedAt ? "Reminded" : "Emailed"} value={shortDate((a.lastRemindedAt ?? a.lastInvitedAt) as string)} />
          )}
          {a.submitted && (a.releasedAt ? <Fact label="Report released" value={shortDate(a.releasedAt)} /> : <Fact label="Report" value="Not released" />)}
        </dl>
      </div>

      {(a.submitted || isAdmin) && (
      <div className="mt-7 flex flex-wrap items-start gap-3">
        {a.submitted ? (
          <>
            {!a.releasedAt && canRelease && <ReleaseButton assessmentId={a.id} back={back} />}
            <Link
              href={`/team/report/${a.id}`}
              target="_blank"
              rel="noopener"
              className={`${!a.releasedAt && canRelease ? "button-quiet !py-[0.6875rem]" : "button"} gap-2`}
            >
              Open report
              <Icon name="external" />
            </Link>
          </>
        ) : (
          isAdmin && (
            <ReminderButton
              assessmentId={a.id}
              lastInvitedAt={a.lastInvitedAt}
              lastRemindedAt={a.lastRemindedAt}
              back={back}
              look="quiet"
              withNote={false}
            />
          )
        )}
      </div>
      )}
    </article>
  );
}

/** A cohort's two assessments, pre-program then post-program. */
function CohortAssessments({ hub, cohortId, name, items }: { hub: ClientHub; cohortId: string | null; name: string | null; items: Assessment[] }) {
  const pre = items.filter((a) => a.kind === "pre");
  const post = items.filter((a) => a.kind === "post");
  const slots: { kind: "pre" | "post"; a: Assessment | null }[] = [
    ...(pre.length ? pre.map((a) => ({ kind: "pre" as const, a })) : [{ kind: "pre" as const, a: null }]),
    ...(post.length ? post.map((a) => ({ kind: "post" as const, a })) : [{ kind: "post" as const, a: null }]),
  ];
  const done = items.filter((a) => a.submitted).length;
  return (
    <section className="mb-10 last:mb-0">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {cohortId && name ? (
          <Link href={`/team/cohorts/${cohortId}`} className="tag tag-link">
            {name}
            <Icon name="arrow" />
          </Link>
        ) : (
          <span className="tag">{name ?? "Sent before campaigns"}</span>
        )}
        <span className="text-sm text-muted">
          {done} of {slots.length} completed
        </span>
      </div>
      <div className="grid gap-5 2xl:grid-cols-2">
        {slots.map((s, i) => (
          <AssessmentCard key={s.a?.id ?? `${s.kind}-${i}`} kind={s.kind} a={s.a} hub={hub} />
        ))}
      </div>
    </section>
  );
}

/**
 * The client's way through the programme, as a row of steps: done steps
 * filled with their date, the next one ringed, the rest faint.
 */
function Journey({ hub, items }: { hub: ClientHub; items: Assessment[] }) {
  const pre = items.find((a) => a.kind === "pre") ?? null;
  const post = items.find((a) => a.kind === "post") ?? null;
  const answering = (a: Assessment | null) => (a?.stage === "in-progress" ? `${a.answered} of ${a.total} answered` : undefined);
  const steps: { label: string; at: string | null; note?: string }[] = [
    { label: "Joined", at: hub.addedAt },
    { label: "Pre-program sent", at: pre?.sentAt ?? null },
    { label: "Pre-program submitted", at: pre?.submittedAt ?? null, note: answering(pre) },
    { label: "Pre-program report released", at: pre?.releasedAt ?? null },
    { label: "Post-program sent", at: post?.sentAt ?? null },
    { label: "Post-program submitted", at: post?.submittedAt ?? null, note: answering(post) },
    { label: "Post-program report released", at: post?.releasedAt ?? null },
  ];
  const next = steps.findIndex((s) => !s.at);
  return (
    <ol className="journey" aria-label="Programme progress">
      {steps.map((s, i) => {
        const state = s.at ? "done" : i === next ? "next" : "later";
        return (
          <li key={s.label} className={`journey-step journey-${state}`}>
            <span className="journey-dot" aria-hidden />
            <p className="journey-label">{s.label}</p>
            <p className="text-xs text-muted">
              {s.at ? shortDate(s.at) : (s.note ?? (state === "next" ? "Next" : "\u00a0"))}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------- the page

async function Hub({ id, done }: { id: string; done?: string }) {
  const hub = await getClientHub(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const isAdmin = hub.login !== undefined;
  const canEdit = hub.detailHistory !== undefined;

  // Assessments grouped by cohort, the most recent cohort first; a cohort the
  // client is in but has not been sent anything yet still shows its two places.
  const groups = new Map<string, { cohortId: string | null; name: string | null; items: Assessment[] }>();
  for (const c of hub.cohorts) groups.set(c.id, { cohortId: c.id, name: c.name, items: [] });
  for (const a of hub.assessments) {
    const key = a.cohortId ?? "none";
    if (!groups.has(key)) groups.set(key, { cohortId: a.cohortId, name: a.campaignLabel, items: [] });
    groups.get(key)!.items.push(a);
  }

  const loginLabel =
    hub.login === undefined
      ? null
      : hub.login === null
        ? { text: "No login", className: "status-not-sent" }
        : hub.login.state === "invited"
          ? { text: "Invitation sent", className: "status-sent" }
          : { text: "Login active", className: "status-completed" };

  const deletable = isAdmin && hub.assessments.every((a) => a.stage === "not-started");

  return (
    <>
      {/* The client's name and their tags. */}
      <header className="mb-8 flex items-center gap-5 sm:gap-7">
        <div className="client-avatar" aria-hidden>
          {initials(hub.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="eyebrow mb-2">Client</p>
          {canEdit ? (
            <InlineField clientId={hub.id} field="name" label="Name" value={hub.name} heading />
          ) : (
            <h1 className="heading-1">{hub.name}</h1>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="tag">Client since {monthYear(hub.addedAt)}</span>
            {hub.isFake && <span className="tag">Invented person</span>}
            {loginLabel && <span className={`status-label ${loginLabel.className}`}>{loginLabel.text}</span>}
          </div>
        </div>
      </header>

      {done && DONE[done] && (
        <p role="status" className="mb-10 notice text-sm">
          {DONE[done]}
        </p>
      )}

      {groups.size > 0 && <Journey hub={hub} items={[...groups.values()][0].items} />}

      <div className="grid items-start gap-8 xl:grid-cols-[25rem_minmax(0,1fr)] xl:gap-10 2xl:grid-cols-[27rem_minmax(0,1fr)]">
        {/* Profile */}
        <aside className="client-panel bg-panel">
          <PanelSection title="Contact">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="contact-icon">
                  <Icon name="mail" />
                </span>
                <div className="min-w-0 flex-1">
                  {canEdit ? (
                    <InlineField clientId={hub.id} field="email" label="Email" type="email" value={hub.details.email ?? ""} empty="Add an email" />
                  ) : (
                    <span className="break-all">{hub.details.email ?? <span className="text-muted">No email</span>}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="contact-icon">
                  <Icon name="phone" />
                </span>
                <div className="min-w-0 flex-1">
                  {canEdit ? (
                    <InlineField clientId={hub.id} field="phone" label="Phone" type="tel" value={hub.details.phone ?? ""} empty="Add a phone number" />
                  ) : (
                    <span>{hub.details.phone ?? <span className="text-muted">No phone</span>}</span>
                  )}
                </div>
              </div>
            </div>
          </PanelSection>

          <PanelSection title={hub.cohorts.length > 1 ? "Cohorts" : "Cohort"}>
            {hub.cohorts.length === 0 ? (
              <p className="text-sm text-muted">Not in a cohort yet</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {hub.cohorts.map((c) => (
                  <Link key={c.id} href={`/team/cohorts/${c.id}`} className="tag tag-link">
                    {c.name}
                    <Icon name="arrow" />
                  </Link>
                ))}
              </div>
            )}
          </PanelSection>

          {hub.coaches !== undefined && (
            <PanelSection title="Coaches and therapists">
              {hub.coaches.length === 0 ? (
                <p className="mb-4 text-sm text-muted">None assigned</p>
              ) : (
                <ul className="mb-5 flex flex-col gap-4">
                  {hub.coaches.map((c) => (
                    <li key={c.name} className="flex items-start gap-3">
                      <span className="client-avatar client-avatar-small" aria-hidden>
                        {initials(c.name)}
                      </span>
                      <div className="min-w-0">
                        <p>{c.name}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {c.sections.length ? (
                            c.sections.map((s) => (
                              <span key={s} className="status-label status-sent">
                                {s}
                              </span>
                            ))
                          ) : (
                            <span className="status-label status-not-sent">No report sections open</span>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/team/accounts?tab=coaches" className="button-quiet gap-2">
                {hub.coaches.length ? "Change coach access" : "Assign a coach"}
                <Icon name="arrow" />
              </Link>
            </PanelSection>
          )}

          {hub.login !== undefined && (
            <PanelSection title="Login">
              {hub.login ? (
                <>
                  <div className="mb-5 flex flex-wrap gap-2">
                    <span className={`status-label ${loginLabel!.className}`}>{loginLabel!.text}</span>
                    <span className={`status-label ${hub.login.twoFactor ? "status-sent" : "status-not-sent"}`}>
                      Two-factor {hub.login.twoFactor ? "on" : "off"}
                    </span>
                  </div>
                  {hub.login.email !== hub.details.email && (
                    <p className="mb-5 break-all text-sm">
                      <span className="text-muted">Signs in as </span>
                      {hub.login.email}
                    </p>
                  )}
                  <Link href={`/team/accounts/${hub.login.userId}`} className="button-quiet gap-2">
                    Manage login
                    <Icon name="arrow" />
                  </Link>
                </>
              ) : hub.details.email ? (
                <ResultForm action={inviteClient} submit="Send login invitation">
                  <input type="hidden" name="clientId" value={hub.id} />
                  <input type="hidden" name="name" value={hub.name} />
                  <input type="hidden" name="email" value={hub.details.email} />
                </ResultForm>
              ) : (
                <p className="text-sm text-muted">Add an email above to send a login invitation.</p>
              )}
            </PanelSection>
          )}

          {deletable && (
            <PanelSection title="Made by mistake?">
              <DialogButton label="Delete this client" title={`Delete ${hub.name}?`} look="risky">
                <p className="mb-6 text-sm text-muted">
                  Possible only while no answer has been saved and no report released. Deleting also removes{" "}
                  {hub.login ? "their login, " : ""}their place in any cohort and any unanswered assessment. It cannot be
                  undone.
                </p>
                <ResultForm action={deleteClient} submit="Delete this client" look="risky">
                  <input type="hidden" name="clientId" value={hub.id} />
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="confirm" required /> Delete {hub.name} for good
                  </label>
                </ResultForm>
              </DialogButton>
            </PanelSection>
          )}
        </aside>

        {/* Assessments */}
        <div className="min-w-0">
          <h2 className="heading-2 mb-6">Assessments</h2>
          {groups.size === 0 ? (
            <div className="border border-dashed border-ink/20 p-8 text-muted">
              No assessments yet. Add {hub.name.split(" ")[0]} to a cohort to send them.
            </div>
          ) : (
            [...groups.values()].map((g) => (
              <CohortAssessments key={g.cohortId ?? "none"} hub={hub} cohortId={g.cohortId} name={g.name} items={g.items} />
            ))
          )}
        </div>
      </div>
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
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(session.role === "admin")} full>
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
