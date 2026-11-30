import Link from "next/link";
import { Suspense } from "react";

import { listClients } from "@/lib/server/assessments.ts";
import { requireTeam, type Session } from "@/lib/server/session.ts";

import { Frame, Loading } from "../frame.tsx";
import { kindLabel, longDate } from "../format.ts";
import { newAssessment } from "./actions.ts";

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
    <ul className="flex flex-col gap-8">
      {clients.map((client) => (
        <li key={client.id} className="border-t border-pinnacle-gray-blue/40 pt-5">
          <h2 className="mb-3 text-xl font-light">{client.name}</h2>
          <ul className="mb-4 flex flex-col gap-2">
            {client.assessments.length === 0 && <li className="text-sm text-pinnacle-gray-blue">No assessments yet.</li>}
            {client.assessments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-3">
                <span>{kindLabel(a.kind)} assessment</span>
                {a.completedAt ? (
                  <>
                    <span className="text-sm text-pinnacle-gray-blue">submitted {longDate(a.completedAt)}</span>
                    <Link href={`/team/report/${a.id}`} className="text-sm underline underline-offset-4">
                      View report
                    </Link>
                  </>
                ) : (
                  <span className="text-sm text-pinnacle-gray-blue">not yet taken</span>
                )}
              </li>
            ))}
          </ul>
          {isAdmin && (
            <form action={newAssessment}>
              <input type="hidden" name="clientId" value={client.id} />
              <button type="submit" className="text-sm text-pinnacle-gray-blue underline underline-offset-4">
                Start a new pre-program assessment
              </button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}

async function TeamHome() {
  const session: Session = await requireTeam();
  const isAdmin = session.role === "admin";
  return (
    <Frame
      name={session.displayName ?? session.email}
      role={session.role!}
      links={isAdmin ? [{ href: "/team/accounts", label: "Logins and coach access" }] : []}
    >
      <h1 className="mb-8 text-3xl font-light">{isAdmin ? "Clients" : "Your clients"}</h1>
      <Clients isAdmin={isAdmin} />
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
