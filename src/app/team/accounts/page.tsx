// Admins only: create logins, and choose which clients each coach or
// therapist works with and which report sections they can see.

import { Suspense } from "react";

import { listAccounts, MIN_PASSWORD_LENGTH } from "@/lib/server/accounts.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../frame.tsx";
import { addCoachClient, removeCoachClient, saveSections } from "../actions.ts";
import { teamLinks } from "../nav.ts";
import { NewLoginForm } from "./new-login-form.tsx";

export const metadata = { title: "Logins and coach access · Pinnacle" };

const ROLE = { admin: "Admin", coach: "Coach / therapist", client: "Client" } as const;

async function Accounts() {
  const view = await listAccounts();
  const clientName = new Map(view.clients.map((c) => [c.id, c.name]));
  const coaches = view.accounts.filter((a) => a.role === "coach");

  return (
    <>
      <section className="mb-14">
        <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Logins</h2>
        <table className="w-full text-left text-sm">
          <thead className="text-pinnacle-gray-blue">
            <tr>
              <th className="py-2 pr-3 font-normal">Name</th>
              <th className="py-2 pr-3 font-normal">Email address</th>
              <th className="py-2 font-normal">Access level</th>
            </tr>
          </thead>
          <tbody>
            {view.accounts.map((a) => (
              <tr key={a.userId} className="border-t border-pinnacle-gray-blue/20 align-top">
                <td className="py-2 pr-3">{a.name}</td>
                <td className="py-2 pr-3 break-all">{a.email}</td>
                <td className="py-2">{ROLE[a.role]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mb-14">
        <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Create a login</h2>
        <p className="mb-6 text-sm text-pinnacle-gray-blue">
          Invented people only until the security review. Choose a password of at least {MIN_PASSWORD_LENGTH} characters
          and share it privately; email invitations arrive with notifications in a later step.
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
      <h1 className="mb-8 text-3xl font-light">Logins and coach access</h1>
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
