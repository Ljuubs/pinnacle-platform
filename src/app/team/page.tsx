import Link from "next/link";
import { Suspense } from "react";

import { listClients } from "@/lib/server/campaigns.ts";
import { requireTeam, type Session } from "@/lib/server/session.ts";

import { kindLabel } from "../format.ts";
import { Frame, Loading } from "../frame.tsx";
import { newClient } from "./actions.ts";
import { field, ResultForm } from "./forms.tsx";
import { teamLinks } from "./nav.ts";
import { StatusText } from "./status.tsx";

export const metadata = { title: "Clients · Pinnacle" };

async function Clients({ isAdmin }: { isAdmin: boolean }) {
  const clients = await listClients();
  if (clients.length === 0) {
    return (
      <p className="text-pinnacle-gray-blue">
        {isAdmin ? "No clients yet." : "No clients have been assigned to you yet. An Admin assigns clients to coaches and therapists."}
      </p>
    );
  }
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-pinnacle-gray-blue">
        <tr>
          <th className="py-2 pr-3 font-normal">Client</th>
          <th className="py-2 pr-3 font-normal">Cohort</th>
          <th className="py-2 font-normal">Latest assessment</th>
        </tr>
      </thead>
      <tbody>
        {clients.map((c) => (
          <tr key={c.id} className="border-t border-pinnacle-gray-blue/20 align-top">
            <td className="py-3 pr-3">
              <Link href={`/team/clients/${c.id}`} className="underline underline-offset-4">
                {c.name}
              </Link>
            </td>
            <td className="py-3 pr-3 text-pinnacle-gray-blue">{c.cohorts.join(", ") || "None"}</td>
            <td className="py-3">
              {c.latest ? (
                <>
                  {kindLabel(c.latest.kind)}: <StatusText stage={c.latest} />
                </>
              ) : (
                <span className="text-pinnacle-gray-blue">None yet</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

async function TeamHome() {
  const session: Session = await requireTeam();
  const isAdmin = session.role === "admin";
  return (
    <Frame name={session.displayName ?? session.email} role={session.role!} links={teamLinks(isAdmin)}>
      <h1 className="mb-8 text-3xl font-light">{isAdmin ? "Clients" : "Your clients"}</h1>
      <Clients isAdmin={isAdmin} />
      {isAdmin && (
        <section className="mt-14">
          <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Add a client</h2>
          <p className="mb-6 text-sm text-pinnacle-gray-blue">
            Invented people only until the security review. Add them to a cohort to send assessments, and create their
            login on the logins page.
          </p>
          <ResultForm action={newClient} submit="Add client">
            <label className="flex flex-col gap-2">
              <span className="text-sm text-pinnacle-gray-blue">Name</span>
              <input name="name" required className={field} />
            </label>
          </ResultForm>
        </section>
      )}
    </Frame>
  );
}

export default function TeamPage() {
  return (
    <Suspense fallback={<Loading />}>
      <TeamHome />
    </Suspense>
  );
}
