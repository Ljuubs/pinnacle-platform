// Admins only: every login and its state, creating logins (by emailed
// invitation, or with a password for invented test logins), and which
// clients each coach or therapist works with (each coach's dashboard opens
// from there). Each login's own page (accounts/[id]) holds the changes:
// access level, password and two-factor resets, removing access.

import Link from "next/link";
import { Suspense } from "react";

import { accessName, listAccounts, MIN_PASSWORD_LENGTH, type Account } from "@/lib/server/accounts.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../frame.tsx";
import { teamLinks } from "../nav.ts";
import { Tabs } from "../tabs.tsx";
import { CoachAccess } from "./coach-access.tsx";
import { NewLoginForm } from "./new-login-form.tsx";

export const metadata = { title: "User access · Pinnacle" };

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));

function status(a: Account): string {
  if (a.state === "removed") return `Access removed${a.removedAt ? ` ${when(a.removedAt)}` : ""}`;
  if (a.state === "invited") return "Invited, no password yet";
  return a.lastSignInAt ? `Last signed in ${when(a.lastSignInAt)}` : "Never signed in";
}

function LoginTable({
  accounts,
  clientName,
  caption,
}: {
  accounts: Account[];
  clientName: Map<string, string>;
  caption?: string;
}) {
  return (
    <table className="table">
      {caption && <caption className="mb-2 text-left text-muted">{caption}</caption>}
      <thead className="text-muted">
        <tr>
          <th className="py-2 pr-3 font-normal">Name</th>
          <th className="py-2 pr-3 font-normal">Access level</th>
          <th className="py-2 pr-3 font-normal">Two-factor</th>
          <th className="py-2 font-normal">Status</th>
        </tr>
      </thead>
      <tbody>
        {accounts.map((a) => (
          <tr key={a.userId} className="border-t border-ink/10 align-top">
            <td className="py-2 pr-3">
              <Link href={`/team/accounts/${a.userId}`} className="link">
                {a.name}
              </Link>
              <span className="block break-all text-muted">{a.email}</span>
              {a.clientId && clientName.has(a.clientId) && (
                <span className="block text-muted">
                  Client record:{" "}
                  <Link href={`/team/clients/${a.clientId}`} className="link">
                    {clientName.get(a.clientId)}
                  </Link>
                </span>
              )}
            </td>
            <td className="py-2 pr-3">{accessName(a)}</td>
            <td className="py-2 pr-3">{a.twoFactor ? "On" : a.role === "client" ? "Off (optional)" : "Not set up"}</td>
            <td className="py-2">{status(a)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type Tab = "team" | "clients" | "coaches" | "removed" | "new";

async function Accounts({ done, tab, client }: { done?: string; tab: Tab; client?: string }) {
  const view = await listAccounts();
  const clientName = new Map(view.clients.map((c) => [c.id, c.name]));
  const active = view.accounts.filter((a) => a.state !== "removed");
  const team = active.filter((a) => a.role !== "client");
  const clientLogins = active.filter((a) => a.role === "client");
  const withoutLogin = view.clients.filter((c) => !c.hasLogin);
  const removed = view.accounts.filter((a) => a.state === "removed");
  const coaches = active.filter((a) => a.role === "coach");
  const shown: Tab = tab === "removed" && removed.length === 0 ? "team" : tab;

  const tabs = [
    { key: "team", label: `Team (${team.length})`, href: "/team/accounts" },
    { key: "clients", label: `Client logins (${clientLogins.length})`, href: "/team/accounts?tab=clients" },
    { key: "coaches", label: "Coach access", href: "/team/accounts?tab=coaches" },
    ...(removed.length ? [{ key: "removed", label: `Access removed (${removed.length})`, href: "/team/accounts?tab=removed" }] : []),
  ];

  return (
    <>
      {done === "login-deleted" && (
        <p role="status" className="mb-10 notice text-sm">
          The login has been deleted for good. The client&rsquo;s profile, answers and reports are kept.
        </p>
      )}
      {shown !== "new" && <Tabs tabs={tabs} current={shown} label="Logins" />}

      {shown === "team" && (
        <section>
          <p className="mb-6 text-sm text-muted">
            Open a name to change their access level, send a new invitation or password-reset link, reset a lost
            two-factor login, or remove their access.
          </p>
          <LoginTable accounts={team} clientName={clientName} />
        </section>
      )}

      {shown === "clients" && (
        <>
          <p className="mb-6 text-sm text-muted">
            Every client login belongs to a client record on the Clients page.{" "}
            {withoutLogin.length === 0
              ? "Every client has a login."
              : `${withoutLogin.length} ${withoutLogin.length === 1 ? "client has" : "clients have"} no login yet: `}
            {withoutLogin.length > 0 && (
              <Link href="/team/accounts?tab=new" className="link">
                give one access
              </Link>
            )}
          </p>
          {clientLogins.length === 0 ? (
            <p className="text-sm text-muted">No client logins yet.</p>
          ) : (
            <LoginTable accounts={clientLogins} clientName={clientName} />
          )}
        </>
      )}

      {shown === "removed" && (
        <section>
          <p className="mb-6 text-sm text-muted">
            These logins cannot sign in. Everything they did is kept. Open a name to give their access back, or to
            delete a login made for testing for good (the client&rsquo;s profile, answers and reports always stay).
          </p>
          <LoginTable accounts={removed} clientName={clientName} />
        </section>
      )}

      {shown === "new" && (
        <section>
          <p className="mb-6 text-sm text-muted">
            Invented people only until the security review. An invitation can go to any email address and carries a
            link to choose their own password; team members then set up two-factor login at their first sign-in. For a
            test login without an inbox, set a password of at least {MIN_PASSWORD_LENGTH} characters yourself and share
            it privately.
          </p>
          <NewLoginForm clients={view.clients} chosen={client} minPassword={MIN_PASSWORD_LENGTH} />
        </section>
      )}

      {shown === "coaches" && (
        <section>
          <p className="mb-8 text-sm text-muted">
            Choose which clients each coach or therapist works with. They see only the clients assigned to them here,
            with their full results, notes and the team&rsquo;s conversations, and can release their reports.
          </p>
          {coaches.length === 0 && (
            <p className="text-sm text-muted">
              Each coach and therapist appears here once they have a login. Use &ldquo;Create a login&rdquo; with the
              access level Coach or Therapist, then assign their clients here.
            </p>
          )}
          <div className="flex flex-col gap-14">
            {coaches.map((coach) => {
              const assigned = view.coachAccess.filter((c) => c.coachId === coach.userId);
              return (
                <div key={coach.userId}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-ink/15 pb-3">
                    <h2 className="heading-2 flex items-center gap-3">
                      {coach.name}
                      <span className="status-label status-not-sent !font-sans">{accessName(coach)}</span>
                    </h2>
                    <Link href={`/team/coaches/${coach.userId}`} className="button-quiet !py-2">
                      Open dashboard
                    </Link>
                  </div>
                  <CoachAccess
                    coachId={coach.userId}
                    coachName={coach.name}
                    assigned={assigned.map((a) => ({
                      clientId: a.clientId,
                      name: clientName.get(a.clientId) ?? "Client",
                    }))}
                    unassigned={view.clients
                      .filter((c) => !assigned.some((a) => a.clientId === c.id))
                      .map((c) => ({ id: c.id, name: c.name }))}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

const TABS: Tab[] = ["team", "clients", "coaches", "removed", "new"];

async function AccountsFrame({ searchParams }: { searchParams: Promise<{ done?: string; tab?: string; client?: string }> }) {
  const session = await requireAdmin();
  const { done, tab, client } = await searchParams;
  const current = TABS.find((t) => t === tab) ?? "team";
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <p className="eyebrow mb-4">{current === "new" ? <Link href="/team/accounts" className="link">User access</Link> : "Settings"}</p>
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <h1 className="heading-1">{current === "new" ? "Create a login" : "User access"}</h1>
        {current !== "new" && (
          <Link href="/team/accounts?tab=new" className="button">
            Create a login
          </Link>
        )}
      </div>
      <Accounts done={done} tab={current} client={client} />
    </Frame>
  );
}

export default function AccountsPage({ searchParams }: PageProps<"/team/accounts">) {
  return (
    <Suspense fallback={<Loading />}>
      <AccountsFrame searchParams={searchParams as Promise<{ done?: string; tab?: string; client?: string }>} />
    </Suspense>
  );
}
