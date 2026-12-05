// "Needs your attention" at the top of the team home page, for Admins
// (review item 1). The four rules were agreed by Mike on 4 Dec 2026:
// a report submitted but not released; an assessment past its due date and
// not submitted; a login invitation not accepted after 7 days; a client in
// a started campaign who has not been sent it.

import Link from "next/link";

import { listAccounts } from "@/lib/server/accounts.ts";
import { needsAttention, type AttentionItem } from "@/lib/server/campaigns.ts";

const INVITATION_DAYS = 7;

/** Invitations sent before this time count as not accepted. */
const invitationCutOff = () => Date.now() - INVITATION_DAYS * 24 * 60 * 60 * 1000;

type Line = { key: string; who: string; what: string; about?: string; href: string; action: string };

const WHAT: Record<AttentionItem["kind"], { what: string; action: string }> = {
  release: { what: "Report waiting to be released", action: "Open the report" },
  overdue: { what: "Past its due date, not submitted", action: "Open the cohort" },
  "not-sent": { what: "Assessment not sent yet", action: "Open the cohort" },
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
        about: i.about,
        href: i.href,
        action: WHAT[i.kind].action,
      })),
    ...logins.accounts
      .filter((a) => a.state === "invited" && a.invitedAt && Date.parse(a.invitedAt) < cutOff)
      .map((a) => ({
        key: `invite:${a.userId}`,
        who: a.name,
        what: `Invitation not accepted after ${INVITATION_DAYS} days`,
        href: `/team/accounts/${a.userId}`,
        action: "Open the login",
      })),
  ];

  return (
    <section className="mb-14" aria-labelledby="attention">
      <h2 id="attention" className="mb-4 flex items-baseline gap-3 border-b border-ink/15 pb-3 heading-2">
        Needs your attention
        {lines.length > 0 && <span className="text-base text-muted">{lines.length}</span>}
      </h2>
      {lines.length === 0 ? (
        <p className="text-sm text-muted">Nothing is waiting on the team.</p>
      ) : (
        <ul className="text-sm">
          {lines.map((l) => (
            <li
              key={l.key}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-ink/10 py-2 sm:grid-cols-[14rem_minmax(0,1fr)_auto]"
            >
              <span className="min-w-0 truncate">{l.who}</span>
              <span className="order-last col-span-2 min-w-0 text-muted sm:order-none sm:col-span-1">
                <span className="text-ink">{l.what}</span>
                {l.about && <span>, {l.about}</span>}
              </span>
              <Link href={l.href} className="link inline-flex min-h-11 items-center whitespace-nowrap sm:min-h-0">
                {l.action}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
