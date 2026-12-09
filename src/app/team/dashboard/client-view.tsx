// One client, seen from a coach's dashboard (design approved by Mike, 8 Dec
// 2026): what the coach needs for this client in one place. Assessments and
// results, the team's notes, and the team's conversation about the client.

import Link from "next/link";
import { notFound } from "next/navigation";

import { getClientHub, NotFoundError, type ClientHub } from "@/lib/server/campaigns.ts";
import type { Session } from "@/lib/server/session.ts";
import { getClientWork } from "@/lib/server/team.ts";
import { cardStage } from "@/lib/team/caseload.ts";

import { ReleaseButton, ReminderButton } from "../notify.tsx";
import { postClientMessage } from "./actions.ts";
import { MessageList, MessageForm } from "./conversation.tsx";
import { NotesLibrary } from "./notes-library.tsx";
import { firstName, Icon, initials, monthYear, PanelSection, ROLE_NAME, StageLabel } from "./ui.tsx";

type Assessment = ClientHub["assessments"][number];

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

function Journey({ hub, pre, post }: { hub: ClientHub; pre: Assessment | null; post: Assessment | null }) {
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
    <ol className="journey" aria-label="Program progress">
      {steps.map((s, i) => {
        const state = s.at ? "done" : i === next ? "next" : "later";
        return (
          <li key={s.label} className={`journey-step journey-${state}`}>
            <span className="journey-dot" aria-hidden />
            <p className="journey-label">{s.label}</p>
            <p className="text-xs text-muted">{s.at ? shortDate(s.at) : (s.note ?? (state === "next" ? "Next" : " "))}</p>
          </li>
        );
      })}
    </ol>
  );
}

function Person({ name, role, you, onDashboard }: { name: string; role: string; you: boolean; onDashboard?: string }) {
  return (
    <li className="flex items-center gap-3">
      <span className="client-avatar client-avatar-small" aria-hidden>
        {initials(name)}
      </span>
      <div className="min-w-0 flex-1">
        <p>{name}</p>
        <div className="mt-1 flex gap-1.5">
          <span className="status-label status-not-sent">{role}</span>
          {you && <span className="status-label status-sent">You</span>}
        </div>
      </div>
      {onDashboard && (
        <Link href={onDashboard} className="button-quiet !min-h-0 !px-3 !py-1.5 text-sm">
          Dashboard
        </Link>
      )}
    </li>
  );
}

/** A compact assessment card: what it is, where it stands, and what to do. */
function AssessmentCard({ kind, a, hub, back }: { kind: "pre" | "post"; a: Assessment | null; hub: ClientHub; back: string }) {
  const title = kind === "pre" ? "Pre-program" : "Post-program";
  if (!a) {
    return (
      <article className="flex flex-col border border-dashed border-ink/25 p-6 sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-4">
          <h3 className="heading-3">{title}</h3>
          <StageLabel stage="not-sent" />
        </div>
        <p className="text-sm">Not sent yet.</p>
      </article>
    );
  }
  const stage = cardStage(a);
  const facts: [string, string][] = [["Sent", shortDate(a.sentAt)]];
  if (a.submitted) {
    facts.push(["Submitted", shortDate(a.submittedAt ?? a.sentAt)]);
    facts.push(a.releasedAt ? ["Released", shortDate(a.releasedAt)] : ["Report", "Not released"]);
  } else {
    facts.push(["Answered", `${a.answered} of ${a.total}`]);
    facts.push(a.dueOn ? ["Due", shortDate(a.dueOn)] : ["Due", "No date"]);
  }
  const canRelease = a.submitted && !a.releasedAt && hub.hasLogin;
  return (
    <article className="client-card flex flex-col bg-panel p-6 sm:p-7">
      <div className="mb-5 flex items-start justify-between gap-4">
        <h3 className="heading-3">{title}</h3>
        <StageLabel stage={stage} />
      </div>
      <dl className="grid grid-cols-3 gap-4">
        {facts.map(([l, v]) => (
          <div key={l}>
            <dt className="mb-0.5 text-xs text-muted">{l}</dt>
            <dd className="text-sm whitespace-nowrap">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap items-start gap-3 pt-6">
        {a.submitted ? (
          <>
            {canRelease && <ReleaseButton assessmentId={a.id} back={back} clientName={hub.name} />}
            <Link
              href={`/team/report/${a.id}?from=${encodeURIComponent(back)}`}
              className={`${canRelease ? "button-quiet !py-[0.6875rem]" : "button-quiet"} gap-2`}
            >
              Open report
              <Icon name="arrow" />
            </Link>
          </>
        ) : (
          <ReminderButton
            assessmentId={a.id}
            lastInvitedAt={a.lastInvitedAt}
            lastRemindedAt={a.lastRemindedAt}
            back={back}
            look="quiet"
            withNote={false}
          />
        )}
      </div>
    </article>
  );
}

/**
 * The page's content. `coach` is whose dashboard this view sits in: the
 * viewer themselves (a coach), or the coach an Admin is looking at.
 */
export async function CoachClientView({
  clientId,
  coach,
  viewer,
  base,
}: {
  clientId: string;
  coach: { userId: string; name: string };
  viewer: Session;
  base: string;
}) {
  const [hub, work] = await Promise.all([
    getClientHub(clientId).catch((error) => {
      if (error instanceof NotFoundError) notFound();
      throw error;
    }),
    getClientWork(clientId),
  ]);
  const own = viewer.userId === coach.userId;
  const coachLink = work.team.find((p) => p.userId === coach.userId);
  // An Admin looking at a coach: only that coach's clients belong here.
  if (!coachLink) notFound();
  const first = firstName(hub.name);
  const back = `${base}/clients/${clientId}`;

  // The latest cohort's pre and post assessments (newest first in the hub).
  const latestCohort = hub.assessments[0]?.cohortId ?? null;
  const items = hub.assessments.filter((a) => a.cohortId === latestCohort);
  const pre = items.find((a) => a.kind === "pre") ?? null;
  const post = items.find((a) => a.kind === "post") ?? null;
  const seenBy = work.team.filter((p) => p.role === "coach" && p.userId !== viewer.userId).map((p) => p.name);

  return (
    <>
      <Link href={base} className="tag tag-link mb-8">
        <Icon name="back" />
        {own ? "Dashboard" : `${coach.name}’s dashboard`}
      </Link>

      <header className="mb-8 flex flex-col gap-6 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-5 sm:gap-7">
          <div className="client-avatar" aria-hidden>
            {initials(hub.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow mb-2">Client</p>
            <h1 className="heading-1">{hub.name}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {hub.cohorts.map((c) => (
                <span key={c.id} className="tag">
                  {c.name}
                </span>
              ))}
              {coachLink.since && (
                <span className="tag">
                  With {own ? "you" : firstName(coach.name)} since {monthYear(coachLink.since)}
                </span>
              )}
              <StageLabel stage={cardStage(post ?? pre)} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          {hub.details.email && (
            <a href={`mailto:${hub.details.email}`} className="button-quiet gap-2">
              <Icon name="mail" />
              Email {first}
            </a>
          )}
          <Link href={`/team/clients/${hub.id}`} className="button-quiet gap-2">
            Client page
            <Icon name="arrow" />
          </Link>
        </div>
      </header>

      <Journey hub={hub} pre={pre} post={post} />

      <div className="grid gap-8 xl:grid-cols-[25rem_minmax(0,1fr)] xl:gap-10 2xl:grid-cols-[27rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8 xl:gap-10">
          <aside className="client-panel bg-panel">
            <PanelSection title="Contact">
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  <span className="contact-icon">
                    <Icon name="mail" />
                  </span>
                  <span className="break-all">{hub.details.email ?? <span className="text-muted">No email</span>}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="contact-icon">
                    <Icon name="phone" />
                  </span>
                  <span>{hub.details.phone ?? <span className="text-muted">No phone</span>}</span>
                </div>
              </div>
            </PanelSection>
            <PanelSection title="Working with this client">
              <ul className="flex flex-col gap-4">
                {work.team.map((p) => (
                  <Person
                    key={p.userId}
                    name={p.name}
                    role={p.relationship === "therapist" ? "Therapist" : p.relationship === "coach" ? "Coach" : ROLE_NAME[p.role]}
                    you={p.userId === viewer.userId}
                    onDashboard={viewer.role === "admin" && p.role === "coach" && p.userId !== coach.userId ? `/team/coaches/${p.userId}` : undefined}
                  />
                ))}
              </ul>
            </PanelSection>
          </aside>
          <section id="conversation" className="client-panel flex flex-1 flex-col bg-panel">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 px-6 py-5 sm:px-7">
              <h2 className="heading-3">Conversation</h2>
              <span className="tag">
                {work.messages.length} {work.messages.length === 1 ? "message" : "messages"}
              </span>
            </div>
            <MessageList messages={work.messages} viewerId={viewer.userId} empty={`No messages about ${first} yet. Everyone working with ${first} reads this conversation, and so do the Admins.`} />
            <MessageForm action={postClientMessage} fields={{ clientId, back }} placeholder={`Write to the team about ${first}`} />
          </section>
        </div>

        <div className="order-first flex min-w-0 flex-col gap-10 xl:order-none">
          <section>
            <h2 className="heading-2 mb-6">Assessments</h2>
            <div className="grid gap-5 2xl:grid-cols-2">
              <AssessmentCard kind="post" a={post} hub={hub} back={back} />
              <AssessmentCard kind="pre" a={pre} hub={hub} back={back} />
            </div>
          </section>
          <NotesLibrary notes={work.notes} clientId={clientId} viewerId={viewer.userId} first={first} seenBy={seenBy} back={back} />
        </div>
      </div>
    </>
  );
}
