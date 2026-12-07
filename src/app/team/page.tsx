import { Suspense } from "react";

import { listClients } from "@/lib/server/campaigns.ts";
import { requireTeam, type Session } from "@/lib/server/session.ts";

import { Frame, Loading } from "../frame.tsx";
import { newClient } from "./actions.ts";
import { field, ResultForm } from "./forms.tsx";
import { teamLinks } from "./nav.ts";
import { Attention } from "./attention.tsx";
import { ClientsTable } from "./clients-table.tsx";
import { DialogButton } from "./dialog-button.tsx";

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
      <ClientsTable clients={clients} />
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
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <h1 className="heading-1">{isAdmin ? "Clients" : "Your clients"}</h1>
        {isAdmin && (
          <DialogButton label="Add a client" title="Add a client">
            <p className="mb-6 text-sm text-muted">
              Invented people only until the security review. Add them to a cohort to send assessments.
            </p>
            <ResultForm action={newClient} submit="Add client" keep>
              <label className="flex flex-col gap-2">
                <span className="text-sm text-muted">Name</span>
                <input name="name" required autoComplete="off" className={field} />
              </label>
              <label className="flex flex-col gap-2">
                <span className="text-sm text-muted">Email</span>
                <input name="email" type="email" autoComplete="off" className={field} />
              </label>
              <label className="flex flex-col gap-2">
                <span className="text-sm text-muted">Phone, with the country code (optional)</span>
                <input name="phone" type="tel" autoComplete="off" className={field} />
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="invite" className="mt-1" />
                <span>
                  Email them a login invitation now
                  <span className="block text-muted">
                    A link to choose a password. You can also send it later from their page.
                  </span>
                </span>
              </label>
            </ResultForm>
          </DialogButton>
        )}
      </div>
      {done === "client-deleted" && (
        <p role="status" className="mb-8 notice text-sm">
          Client deleted, with their login.
        </p>
      )}
      {isAdmin && <Attention />}
      <Clients isAdmin={isAdmin} />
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
