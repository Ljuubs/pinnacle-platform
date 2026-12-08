// "Needs your attention" at the top of the team home page, for Admins
// (review item 1). The four rules were agreed by Mike on 4 Dec 2026:
// a report submitted but not released; an assessment past its due date and
// not submitted; a login invitation not accepted after 7 days; a client in
// a started campaign who has not been sent it.
//
// Laid out with Mike on 8 Dec 2026: one group per kind of task, each with
// its own heading and count, Pre-program and Post-program told apart by
// colour, and the facts in their own labelled columns (client,
// assessment, cohort, the date that matters) instead of one line joined by
// commas. Left out when nothing is waiting.

import Link from "next/link";

import { listAccounts } from "@/lib/server/accounts.ts";
import { needsAttention, type AttentionItem } from "@/lib/server/campaigns.ts";

import { kindLabel } from "../format.ts";
import { Arrow, initials, shortDate } from "./cohorts/parts.tsx";

const INVITATION_DAYS = 7;

/** Invitations sent before this time count as not accepted. */
const invitationCutOff = () => Date.now() - INVITATION_DAYS * 24 * 60 * 60 * 1000;

type Line = {
  key: string;
  who: string;
  assessment: "pre" | "post" | null;
  cohort: string | null;
  date: string | null;
  href: string;
};

type Group = {
  key: string;
  title: string;
  /** The heading of the date column, or null when the group has no date. */
  dateLabel: string | null;
  action: string;
  lines: Line[];
};

function GroupBlock({ g }: { g: Group }) {
  return (
    <div className="attention-group">
      <div className="attention-head">
        <h3 className="flex items-center gap-3 heading-3">
          {g.title}
          <span className="tag tabular-nums">{g.lines.length}</span>
        </h3>
        <span className="attention-col">Client</span>
        <span className="attention-col">Assessment</span>
        <span className="attention-col">Cohort</span>
        <span className="attention-col">{g.dateLabel ?? ""}</span>
        <span />
      </div>
      <ul>
        {g.lines.map((l) => (
          <li key={l.key} className="attention-row">
            <span className="attention-who">
              <span className="face" aria-hidden>
                {initials(l.who)}
              </span>
              <span className="min-w-0 truncate">{l.who}</span>
            </span>
            <span className="attention-cell" data-label="Assessment">
              {l.assessment ? (
                <span className={`kind-label kind-${l.assessment}`}>{kindLabel(l.assessment)}</span>
              ) : (
                <span className="text-muted">–</span>
              )}
            </span>
            <span className="attention-cell" data-label="Cohort">
              {l.cohort ? <span className="tag tag-cohort">{l.cohort}</span> : <span className="text-muted">–</span>}
            </span>
            <span className="attention-cell tabular-nums" data-label={g.dateLabel ?? undefined}>
              {l.date ? shortDate(l.date) : ""}
            </span>
            <Link href={l.href} className="tag tag-link attention-action">
              {g.action}
              <Arrow />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export async function Attention() {
  const [items, logins] = await Promise.all([needsAttention(), listAccounts()]);
  const cutOff = invitationCutOff();
  const of = (kind: AttentionItem["kind"]): Line[] =>
    items
      .filter((i) => i.kind === kind)
      .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.clientName.localeCompare(b.clientName))
      .map((i) => ({
        key: `${i.kind}:${i.href}:${i.clientId}:${i.assessment}`,
        who: i.clientName,
        assessment: i.assessment,
        cohort: i.cohort,
        date: i.date,
        href: i.href,
      }));
  const groups: Group[] = [
    { key: "release", title: "Reports to release", dateLabel: "Submitted", action: "Open the report", lines: of("release") },
    { key: "overdue", title: "Past their due date", dateLabel: "Was due", action: "Open the cohort", lines: of("overdue") },
    { key: "not-sent", title: "Assessments not yet sent", dateLabel: null, action: "Open the cohort", lines: of("not-sent") },
    {
      key: "invite",
      title: `Invitations not accepted after ${INVITATION_DAYS} days`,
      dateLabel: "Invited",
      action: "Open the login",
      lines: logins.accounts
        .filter((a) => a.state === "invited" && a.invitedAt && Date.parse(a.invitedAt) < cutOff)
        .map((a) => ({
          key: `invite:${a.userId}`,
          who: a.name,
          assessment: null,
          cohort: null,
          date: a.invitedAt,
          href: `/team/accounts/${a.userId}`,
        })),
    },
  ].filter((g) => g.lines.length > 0);
  const total = groups.reduce((n, g) => n + g.lines.length, 0);

  // Nothing waiting: the counts above already say so, so the panel is left out (Mike, 8 Dec 2026).
  if (total === 0) return null;
  return (
    <section className="client-panel mb-10 bg-panel" aria-labelledby="attention">
      <div className="flex items-center gap-3 px-6 pt-6 sm:px-7 sm:pt-7">
        <h2 id="attention" className="heading-2">
          Needs your attention
        </h2>
        <span className="tag tag-alert">{total}</span>
      </div>
      <div className="px-6 pb-4 sm:px-7">
        {groups.map((g) => (
          <GroupBlock key={g.key} g={g} />
        ))}
      </div>
    </section>
  );
}
