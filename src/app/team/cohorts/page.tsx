import Link from "next/link";
import { Suspense } from "react";

import { listCohorts } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { kindLabel, longDate } from "../../format.ts";
import { Frame, Loading } from "../../frame.tsx";
import { newCohort } from "../actions.ts";
import { field, ResultForm } from "../forms.tsx";
import { teamLinks } from "../nav.ts";

export const metadata = { title: "Cohorts · Pinnacle" };

async function Cohorts({ isAdmin }: { isAdmin: boolean }) {
  const cohorts = await listCohorts();
  if (cohorts.length === 0) {
    return <p className="text-pinnacle-gray-blue">{isAdmin ? "No cohorts yet." : "None of your clients is in a cohort yet."}</p>;
  }
  return (
    <ul className="flex flex-col gap-8">
      {cohorts.map((c) => (
        <li key={c.id} className="border-t border-pinnacle-gray-blue/40 pt-5">
          <h2 className="mb-1 text-xl font-light">
            <Link href={`/team/cohorts/${c.id}`} className="underline underline-offset-4">
              {c.name}
            </Link>
          </h2>
          <p className="mb-3 text-sm text-pinnacle-gray-blue">
            {c.endsOn ? `${longDate(c.startsOn)} to ${longDate(c.endsOn)}` : `From ${longDate(c.startsOn)}`} ·{" "}
            {isAdmin ? `${c.members} ${c.members === 1 ? "client" : "clients"}` : "your clients in it are shown"}
          </p>
          {c.campaigns.length === 0 && <p className="text-sm text-pinnacle-gray-blue">No campaign started.</p>}
          <ul className="flex flex-col gap-1 text-sm">
            {c.campaigns.map((k) => (
              <li key={k.id}>
                {kindLabel(k.kind)}: {k.tally.submitted} of {k.tally.sent} submitted
                <span className="text-pinnacle-gray-blue">
                  {" "}
                  · {k.tally.inProgress} in progress · {k.tally.notStarted} not started
                  {k.dueOn && ` · due ${longDate(k.dueOn)}`}
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

async function CohortsHome() {
  const session = await requireTeam();
  const isAdmin = session.role === "admin";
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(isAdmin)}>
      <h1 className="mb-8 text-3xl font-light">Cohorts</h1>
      <Cohorts isAdmin={isAdmin} />
      {isAdmin && (
        <section className="mt-14">
          <h2 className="mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Add a cohort</h2>
          <ResultForm action={newCohort} submit="Add cohort">
            <label className="flex flex-col gap-2">
              <span className="text-sm text-pinnacle-gray-blue">Name, for example Summit March 2027</span>
              <input name="name" required className={field} />
            </label>
            <div className="flex flex-wrap gap-4">
              <label className="flex flex-col gap-2">
                <span className="text-sm text-pinnacle-gray-blue">Starts</span>
                <input type="date" name="startsOn" required className={field} />
              </label>
              <label className="flex flex-col gap-2">
                <span className="text-sm text-pinnacle-gray-blue">Ends (optional)</span>
                <input type="date" name="endsOn" className={field} />
              </label>
            </div>
          </ResultForm>
        </section>
      )}
    </Frame>
  );
}

export default function CohortsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CohortsHome />
    </Suspense>
  );
}
