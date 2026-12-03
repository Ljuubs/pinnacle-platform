// Admins only: every login and its state, creating logins (by emailed
// invitation, or with a password for invented test logins), and which
// clients each coach or therapist works with and which report sections
// they can see. Each login's own page (accounts/[id]) holds the changes:
// access level, password and two-factor resets, removing access.

import Link from "next/link";
import { Suspense } from "react";

import { listAccounts, MIN_PASSWORD_LENGTH, type Account } from "@/lib/server/accounts.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../frame.tsx";
import { addCoachClient, removeCoachClient, saveSections } from "../actions.ts";
import { teamLinks } from "../nav.ts";
import { NewLoginForm } from "./new-login-form.tsx";

export const metadata = { title: "Team and logins · Pinnacle" };

const ROLE = {
  admin: "Admin",
  coach: "Coach / therapist",
  client: "Client",
} as const;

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
                  Login for{" "}
                  <Link href={`/team/clients/${a.clientId}`} className="link">
                    {clientName.get(a.clientId)}
                  </Link>
                </span>
              )}
            </td>
            <td className="py-2 pr-3">{ROLE[a.role]}</td>
            <td className="py-2 pr-3">{a.twoFactor ? "On" : a.role === "client" ? "Off (optional)" : "Not set up"}</td>
            <td className="py-2">{status(a)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

async function Accounts({ done }: { done?: string }) {
  const view = await listAccounts();
  const clientName = new Map(view.clients.map((c) => [c.id, c.name]));
  const active = view.accounts.filter((a) => a.state !== "removed");
  const team = active.filter((a) => a.role !== "client");
  const clientLogins = active.filter((a) => a.role === "client");
  const removed = view.accounts.filter((a) => a.state === "removed");
  const coaches = active.filter((a) => a.role === "coach");

  return (
    <>
      {done === "login-deleted" && (
        <p role="status" className="mb-10 notice text-sm">
          The login has been deleted for good. The client&rsquo;s profile, answers and reports are kept.
        </p>
      )}
      <section className="mb-14">
        <h2 className="mb-4 border-b border-ink/15 pb-3 heading-2">Team</h2>
        <p className="mb-6 text-sm text-muted">
          Open a name to change their access level, send a new invitation or password-reset link, reset a lost
          two-factor login, or remove their access.
        </p>
        <LoginTable accounts={team} clientName={clientName} />
      </section>

      <section className="mb-14">
        <h2 className="mb-4 border-b border-ink/15 pb-3 heading-2">Client logins</h2>
        {clientLogins.length === 0 ? (
          <p className="text-sm text-muted">No client logins yet.</p>
        ) : (
          <LoginTable accounts={clientLogins} clientName={clientName} />
        )}
      </section>

      {removed.length > 0 && (
        <section className="mb-14">
          <h2 className="mb-4 border-b border-ink/15 pb-3 heading-2">Access removed</h2>
          <p className="mb-6 text-sm text-muted">
            These logins cannot sign in. Everything they did is kept. Open a name to give their access back, or to
            delete a login made for testing for good (the client&rsquo;s profile, answers and reports always stay).
          </p>
          <LoginTable accounts={removed} clientName={clientName} />
        </section>
      )}

      <section className="mb-14">
        <h2 className="mb-4 border-b border-ink/15 pb-3 heading-2">Create a login</h2>
        <p className="mb-6 text-sm text-muted">
          Invented people only until the security review. An invitation can go to any email address and carries a link
          to choose their own password; team members then set up two-factor login at their first sign-in. For a test
          login without an inbox, set a password of at least {MIN_PASSWORD_LENGTH} characters yourself and share it
          privately.
        </p>
        <NewLoginForm clients={view.clients.filter((c) => !c.hasLogin)} minPassword={MIN_PASSWORD_LENGTH} />
      </section>

      <section className="mb-14">
        <h2 className="mb-4 border-b border-ink/15 pb-3 heading-2">Coach and therapist access</h2>
        <p className="mb-6 text-sm text-muted">
          Choose which clients each coach or therapist works with, and which sections of those clients&rsquo; reports
          they may read. They see only the clients assigned to them here, and no report section until you tick it.
        </p>
        {coaches.length === 0 && (
          <p className="text-sm text-muted">
            Each coach and therapist will appear here once they have a login. To add one, use Create a login above with
            the access level Coach / therapist; you can then assign their clients here.
          </p>
        )}
        <div className="flex flex-col gap-10">
          {coaches.map((coach) => {
            const assigned = view.coachAccess.filter((c) => c.coachId === coach.userId);
            const unassigned = view.clients.filter((c) => !assigned.some((a) => a.clientId === c.id));
            return (
              <div key={coach.userId}>
                <h3 className="mb-4 heading-3">{coach.name}</h3>
                <ul className="mb-4 flex flex-col gap-4">
                  {assigned.length === 0 && <li className="text-sm text-muted">No clients assigned.</li>}
                  {assigned.map((a) => (
                    <li key={a.clientId} className="border border-ink/15 bg-panel p-4">
                      <p className="mb-3">{clientName.get(a.clientId)}</p>
                      <form action={saveSections} className="flex flex-col gap-2">
                        <input type="hidden" name="coachId" value={coach.userId} />
                        <input type="hidden" name="clientId" value={a.clientId} />
                        {view.sections.map((s) => (
                          <label key={s.id} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              name="section"
                              value={s.id}
                              defaultChecked={a.sections.includes(s.id)}
                            />
                            {s.name}
                          </label>
                        ))}
                        <button type="submit" className="mt-2 self-start text-sm link">
                          Save sections
                        </button>
                      </form>
                      <form action={removeCoachClient} className="mt-3">
                        <input type="hidden" name="coachId" value={coach.userId} />
                        <input type="hidden" name="clientId" value={a.clientId} />
                        <button type="submit" className="text-sm text-muted link">
                          Remove this client from {coach.name}
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
                {unassigned.length > 0 && (
                  <form action={addCoachClient} className="flex flex-wrap items-center gap-3 text-sm">
                    <input type="hidden" name="coachId" value={coach.userId} />
                    <select name="clientId" required className="field">
                      {unassigned.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="link">
                      Assign client
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

async function AccountsFrame({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const session = await requireAdmin();
  const { done } = await searchParams;
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <p className="eyebrow mb-4">Settings</p>
      <h1 className="mb-10 heading-1">Team and logins</h1>
      <Accounts done={done} />
    </Frame>
  );
}

export default function AccountsPage({ searchParams }: PageProps<"/team/accounts">) {
  return (
    <Suspense fallback={<Loading />}>
      <AccountsFrame searchParams={searchParams as Promise<{ done?: string }>} />
    </Suspense>
  );
}
