// "Needs your attention" at the top of the team home page, for Admins
// (review item 1). The four rules were agreed by Mike on 4 Dec 2026:
// a report submitted but not released; an assessment past its due date and
// not submitted; a login invitation not accepted after 7 days; a client in
// a started campaign who has not been sent it.

import Link from "next/link";

import { listAccounts } from "@/lib/server/accounts.ts";
import { needsAttention, type AttentionItem } from "@/lib/server/campaigns.ts";

import { Arrow, initials } from "./cohorts/parts.tsx";

const INVITATION_DAYS = 7;

/** Invitations sent before this time count as not accepted. */
const invitationCutOff = () => Date.now() - INVITATION_DAYS * 24 * 60 * 60 * 1000;

type Line = { key: string; who: string; what: string; tone: string; about?: string; href: string; action: string };

const WHAT: Record<AttentionItem["kind"], { what: string; tone: string; action: string }> = {
  release: { what: "Report to release", tone: "status-sent", action: "Open the report" },
  overdue: { what: "Past due date", tone: "status-overdue", action: "Open the cohort" },
  "not-sent": { what: "Assessment not sent", tone: "status-not-sent", action: "Open the cohort" },
};

export async function Attention() {
  const [items, logins] = await Promise.all([needsAttention(), listAccounts()]);
  const cutOff = invitationCutOff();
  const order: AttentionItem["kind"][] = ["release", "overdue", "not-sent"];
  const lines: Line[] = [
    ...items
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.clientName.localeCompare(b.clientName))
      .map((i) => ({
        key: `${i.kind}:${i.href}:${i.clientId}:${i.about}`,
        who: i.clientName,
        what: WHAT[i.kind].what,
        tone: WHAT[i.kind].tone,
        about: i.about,
        href: i.href,
        action: WHAT[i.kind].action,
      })),
    ...logins.accounts
      .filter((a) => a.state === "invited" && a.invitedAt && Date.parse(a.invitedAt) < cutOff)
      .map((a) => ({
        key: `invite:${a.userId}`,
        who: a.name,
        what: `Invitation not accepted in ${INVITATION_DAYS} days`,
        tone: "status-not-sent",
        href: `/team/accounts/${a.userId}`,
        action: "Open the login",
      })),
  ];

  // Nothing waiting: the counts above already say so, so the panel is left out (Mike, 8 Dec 2026).
  if (lines.length === 0) return null;
  return (
    <section className="client-panel mb-10 bg-panel" aria-labelledby="attention">
      <div className="flex items-center gap-3 px-6 pt-6 sm:px-7 sm:pt-7">
        <h2 id="attention" className="heading-2">
          Needs your attention
        </h2>
        <span className="tag tag-alert">{lines.length}</span>
      </div>
      <ul className="mt-4 px-6 pb-3 sm:px-7">
        {lines.map((l) => (
          <li key={l.key} className="attention-row">
            <span className="flex min-w-0 items-center gap-3">
              <span className="face" aria-hidden>
                {initials(l.who)}
              </span>
              <span className="min-w-0 truncate">{l.who}</span>
            </span>
            <span className="flex min-w-0 items-center gap-3">
              <span className="attention-what">
                <span className={`status-label ${l.tone}`}>{l.what}</span>
              </span>
              {l.about && <span className="min-w-0 truncate text-sm" title={l.about}>{l.about}</span>}
            </span>
            <Link href={l.href} className="tag tag-link attention-action">
              {l.action}
              <Arrow />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
