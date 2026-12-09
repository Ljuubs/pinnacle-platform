import { Suspense } from "react";

import { listClients } from "@/lib/server/campaigns.ts";
import { requireTeam, type Session } from "@/lib/server/session.ts";
import { countSteps, stepOf } from "@/lib/campaigns/client-list.ts";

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
      <div className="border border-dashed border-ink/25 p-10 text-muted">
        {isAdmin ? "No clients yet." : "No clients have been assigned to you yet."}
      </div>
    );
  }
  const counts = countSteps(clients.map((c) => ({ pre: stepOf(c.pre), post: stepOf(c.post) })));
  const tiles: { label: string; value: number; alert?: boolean }[] = [
    { label: isAdmin ? "Clients" : "Your clients", value: clients.length },
    { label: "Awaiting answers", value: counts.awaiting },
    { label: "Reports to release", value: counts.toRelease, alert: counts.toRelease > 0 },
    { label: "Past due date", value: counts.overdue, alert: counts.overdue > 0 },
  ];
  return (
    <>
      <dl className="mb-10 grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-5">
        {tiles.map((t) => (
          <div key={t.label} className={`client-panel count-tile bg-panel ${t.alert ? "count-tile-alert" : ""}`}>
            <dt className="text-sm text-muted">{t.label}</dt>
            <dd className="font-display text-4xl leading-none">{t.value}</dd>
          </div>
        ))}
      </dl>
      {isAdmin && <Attention />}
      <ClientsTable clients={clients} title={isAdmin ? "All clients" : "Your clients"} />
    </>
  );
}

async function TeamHome({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const session: Session = await requireTeam();
  const { done } = await searchParams;
  const isAdmin = session.role === "admin";
  return (
    <Frame name={session.displayName ?? session.email} role={session.role!} links={teamLinks(isAdmin)} full>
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
