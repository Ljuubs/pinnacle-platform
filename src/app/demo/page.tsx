import Link from "next/link";
import { Suspense } from "react";

import { listClients } from "@/lib/server/assessments.ts";

import { newAssessment, signOut } from "./actions.ts";
import { kindLabel, longDate } from "./format.ts";

export const metadata = { title: "Preview · Pinnacle" };

async function Clients() {
  const clients = await listClients();
  return (
    <ul className="flex flex-col gap-8">
      {clients.map((client) => (
        <li key={client.id} className="border-t border-pinnacle-gray-blue/40 pt-5">
          <h2 className="mb-3 text-xl font-light">{client.name}</h2>
          <ul className="mb-4 flex flex-col gap-2">
            {client.assessments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-3">
                <span>{kindLabel(a.kind)} assessment</span>
                {a.completedAt ? (
                  <>
                    <span className="text-sm text-pinnacle-gray-blue">submitted {longDate(a.completedAt)}</span>
                    <Link href={`/demo/report/${a.id}`} className="text-sm underline underline-offset-4">
                      View report
                    </Link>
                  </>
                ) : (
                  <>
                    <span className="text-sm text-pinnacle-gray-blue">not yet taken</span>
                    <Link href={`/demo/survey/${a.id}`} className="text-sm underline underline-offset-4">
                      Take survey
                    </Link>
                  </>
                )}
              </li>
            ))}
          </ul>
          <form action={newAssessment}>
            <input type="hidden" name="clientId" value={client.id} />
            <button type="submit" className="text-sm text-pinnacle-gray-blue underline underline-offset-4">
              Start a new pre-program assessment
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}

export default function DemoHome() {
  return (
    <main>
      <div className="mb-8 flex items-baseline justify-between gap-4">
        <h1 className="text-3xl font-light">Fake clients</h1>
        <form action={signOut}>
          <button type="submit" className="text-sm text-pinnacle-gray-blue underline underline-offset-4">
            Sign out
          </button>
        </form>
      </div>
      <Suspense fallback={<p className="text-pinnacle-gray-blue">Loading…</p>}>
        <Clients />
      </Suspense>
    </main>
  );
}
