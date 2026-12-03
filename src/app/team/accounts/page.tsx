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

const ROLE = { admin: "Admin", coach: "Coach / therapist", client: "Client" } as const;

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

function status(a: Account): string {
  if (a.state === "removed") return `Access removed${a.removedAt ? ` ${when(a.removedAt)}` : ""}`;
  if (a.state === "invited") return "Invited, no password yet";
  return a.lastSignInAt ? `Last signed in ${when(a.lastSignInAt)}` : "Never signed in";
}

function LoginTable({ accounts, caption }: { accounts: Account[]; caption?: string }) {
  return (
    <table className="w-full text-left text-sm">
      {caption && <caption className="mb-2 text-left text-pinnacle-gray-blue">{caption}</caption>}
      <thead className="text-pinnacle-gray-blue">
        <tr>
          <th className="py-2 pr-3 font-normal">Name</th>
          <th className="py-2 pr-3 font-normal">Access level</th>
          <th className="py-2 pr-3 font-normal">Two-factor</th>
          <th className="py-2 font-normal">Status</th>
        </tr>
      </thead>
      <tbody>
        {accounts.map((a) => (
          <tr key={a.userId} className="border-t border-pinnacle-gray-blue/20 align-top">
            <td className="py-2 pr-3">
              <Link href={`/team/accounts/${a.userId}`} className="underline underline-offset-4">
                {a.name}
              </Link>
              <span className="block break-all text-pinnacle-gray-blue">{a.email}</span>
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

async function Accounts() {
  const view = await listAccounts();
  const clientName = new Map(view.clients.map((c) => [c.id, c.name]));
  const active = view.accounts.filter((a) => a.state !== "removed");
  const team = active.filter((a) => a.role !== "client");
  const clientLogins = active.filter((a) => a.role === "client");
  const removed = view.accounts.filter((a) => a.state === "removed");
  const coaches = active.filter((a) => a.role === "coach");

  return (
    <>
      <section className="mb-14">
        <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Team</h2>
        <p className="mb-6 text-sm text-pinnacle-gray-blue">
          Open a name to change their access level, send a new invitation or password-reset link, reset a lost
          two-factor login, or remove their access.
        </p>
        <LoginTable accounts={team} />
      </section>

      <section className="mb-14">
        <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Client logins</h2>
        {clientLogins.length === 0 ? <p className="text-pinnacle-gray-blue">No client logins yet.</p> : <LoginTable accounts={clientLogins} />}
      </section>

      {removed.length > 0 && (
        <section className="mb-14">
          <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Access removed</h2>
          <p className="mb-6 text-sm text-pinnacle-gray-blue">
            These logins cannot sign in. Everything they did is kept, and an Admin can give their access back.
          </p>
          <LoginTable accounts={removed} />
        </section>
      )}

      <section className="mb-14">
        <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Create a login</h2>
        <p className="mb-6 text-sm text-pinnacle-gray-blue">
          Invented people only until the security review. An invitation emails them a link to choose their own
          password; team members then set up two-factor login at their first sign-in. During the build, email goes
          only to Pinnacle addresses, so for other invented logins set a password of at least {MIN_PASSWORD_LENGTH}{" "}
          characters yourself and share it privately.
        </p>
        <NewLoginForm clients={view.clients.filter((c) => !c.hasLogin)} minPassword={MIN_PASSWORD_LENGTH} />
      </section>

      <section className="mb-14">
        <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Coach and therapist access</h2>
        <p className="mb-6 text-sm text-pinnacle-gray-blue">
          A coach or therapist sees only the clients assigned to them, and for each client only the report sections
          ticked here. Nothing is ticked until you tick it.
        </p>
        {coaches.length === 0 && <p className="text-pinnacle-gray-blue">No coach or therapist logins yet.</p>}
        <div className="flex flex-col gap-10">
          {coaches.map((coach) => {
            const assigned = view.coachAccess.filter((c) => c.coachId === coach.userId);
            const unassigned = view.clients.filter((c) => !assigned.some((a) => a.clientId === c.id));
            return (
              <div key={coach.userId}>
                <h3 className="mb-4 text-xl font-light">{coach.name}</h3>
                <ul className="mb-4 flex flex-col gap-4">
                  {assigned.length === 0 && <li className="text-sm text-pinnacle-gray-blue">No clients assigned.</li>}
                  {assigned.map((a) => (
                    <li key={a.clientId} className="rounded border border-pinnacle-gray-blue/30 p-4">
                      <p className="mb-3">{clientName.get(a.clientId)}</p>
                      <form action={saveSections} className="flex flex-col gap-2">
                        <input type="hidden" name="coachId" value={coach.userId} />
                        <input type="hidden" name="clientId" value={a.clientId} />
                        {view.sections.map((s) => (
                          <label key={s.id} className="flex items-center gap-2 text-sm">
                            <input type="checkbox" name="section" value={s.id} defaultChecked={a.sections.includes(s.id)} />
                            {s.name}
                          </label>
                        ))}
                        <button type="submit" className="mt-2 self-start text-sm underline underline-offset-4">
                          Save sections
                        </button>
                      </form>
                      <form action={removeCoachClient} className="mt-3">
                        <input type="hidden" name="coachId" value={coach.userId} />
                        <input type="hidden" name="clientId" value={a.clientId} />
                        <button type="submit" className="text-sm text-pinnacle-gray-blue underline underline-offset-4">
                          Remove this client from {coach.name}
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
                {unassigned.length > 0 && (
                  <form action={addCoachClient} className="flex flex-wrap items-center gap-3 text-sm">
                    <input type="hidden" name="coachId" value={coach.userId} />
                    <select name="clientId" required className="rounded border border-pinnacle-gray-blue/50 bg-black px-3 py-2">
                      {unassigned.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="underline underline-offset-4">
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

async function AccountsFrame() {
  const session = await requireAdmin();
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <h1 className="mb-8 text-3xl font-light">Team and logins</h1>
      <Accounts />
    </Frame>
  );
}

export default function AccountsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AccountsFrame />
    </Suspense>
  );
}
