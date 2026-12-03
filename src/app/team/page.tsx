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
      <p className="text-muted">
        {isAdmin
          ? "No clients yet."
          : "No clients have been assigned to you yet. An Admin assigns clients to coaches and therapists."}
      </p>
    );
  }
  const count = (stage: string) => clients.filter((c) => c.latest?.stage === stage).length;
  const figures = [
    { value: clients.length, label: isAdmin ? "Clients" : "Your clients" },
    {
      value: count("not-started") + clients.filter((c) => !c.latest).length,
      label: "Assessments not started",
    },
    { value: count("in-progress"), label: "Assessments in progress" },
    { value: count("submitted"), label: "Assessments submitted" },
  ];
  return (
    <>
      <dl className="mb-14 grid grid-cols-2 border-t border-ink sm:grid-cols-4">
        {figures.map((f, i) => (
          <div key={f.label} className={`pt-5 pr-6 pb-2 ${i > 0 ? "sm:border-l sm:border-ink/10 sm:pl-6" : ""}`}>
            <dd className="font-display text-[2.5rem] leading-none">{f.value}</dd>
            <dt className="mt-2.5 text-sm text-muted">{f.label}</dt>
          </div>
        ))}
      </dl>
      <h2 className="heading-2 mb-5">All clients</h2>
      <table className="table">
        <thead className="text-muted">
          <tr>
            <th className="py-2 pr-3 font-normal">Client</th>
            <th className="py-2 pr-3 font-normal">Cohort</th>
            <th className="py-2 font-normal">Latest assessment</th>
          </tr>
        </thead>
        <tbody>
          {clients.map((c) => (
            <tr key={c.id} className="border-t border-ink/10 align-top">
              <td className="py-3 pr-3">
                <Link href={`/team/clients/${c.id}`} className="link">
                  {c.name}
                </Link>
              </td>
              <td className="py-3 pr-3 text-muted">{c.cohorts.join(", ") || "None"}</td>
              <td className="py-3">
                {c.latest ? (
                  <>
                    {kindLabel(c.latest.kind)}: <StatusText stage={c.latest} />
                  </>
                ) : (
                  <span className="text-muted">None yet</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

async function TeamHome({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const session: Session = await requireTeam();
  const { done } = await searchParams;
  const isAdmin = session.role === "admin";
  return (
    <Frame name={session.displayName ?? session.email} role={session.role!} links={teamLinks(isAdmin)}>
      <p className="eyebrow mb-4">Summit</p>
      <h1 className="heading-1 mb-10">{isAdmin ? "Clients" : "Your clients"}</h1>
      {done === "client-deleted" && (
        <p role="status" className="mb-8 notice text-sm">
          Client deleted, with their login.
        </p>
      )}
      <Clients isAdmin={isAdmin} />
      {isAdmin && (
        <section className="mt-14">
          <h2 className="mb-4 border-b border-ink/15 pb-3 heading-2">Add a client</h2>
          <p className="mb-6 text-sm text-muted">
            Invented people only until the security review. Add them to a cohort to send assessments, and create their
            login on the logins page.
          </p>
          <ResultForm action={newClient} submit="Add client">
            <label className="flex flex-col gap-2">
              <span className="text-sm text-muted">Name</span>
              <input name="name" required className={field} />
            </label>
          </ResultForm>
        </section>
      )}
    </Frame>
  );
}

export default function TeamPage({ searchParams }: PageProps<"/team">) {
  return (
    <Suspense fallback={<Loading />}>
      <TeamHome searchParams={searchParams as Promise<{ done?: string }>} />
    </Suspense>
  );
}
