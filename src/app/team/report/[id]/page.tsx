import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { designReport } from "@/lib/report/designed.ts";
import { templateFor } from "@/lib/report/template.ts";
import { getReport, NotFoundError } from "@/lib/server/assessments.ts";
import { releasesOf } from "@/lib/server/releases.ts";
import { requireTeam } from "@/lib/server/session.ts";

import { longDate } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { teamLinks } from "../../nav.ts";
import { Arrow } from "../../cohorts/parts.tsx";
import { ReleaseButton } from "../../notify.tsx";
import { WithdrawButton } from "../../undoable.tsx";

export const metadata = { title: "Report · Pinnacle" };

async function ReleasePanel({ id, clientName }: { id: string; clientName: string }) {
  const releases = await releasesOf(id);
  const current = releases.find((r) => !r.withdrawnAt);
  const withdrawn = releases.filter((r) => r.withdrawnAt);
  return (
    <section className="client-panel mb-6 flex flex-wrap items-center justify-between gap-4 bg-panel px-6 py-5">
      <div className="flex flex-wrap items-center gap-2">
        {current ? (
          <>
            <span className="status-label status-completed">Released {longDate(current.releasedAt)}</span>
            <span className="status-label status-not-sent">Frozen copy</span>
          </>
        ) : (
          <span className="status-label status-sent">Not released yet</span>
        )}
        {withdrawn.map((r) => (
          <span key={r.id} className="status-label status-not-sent">
            Withdrawn {longDate(r.withdrawnAt!)}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {current ? (
          <>
            <a href={`/released/${current.id}`} className="button-quiet" target="_blank" rel="noopener">
              Released copy
            </a>
            <WithdrawButton releaseId={current.id} clientName={clientName} />
          </>
        ) : (
          <ReleaseButton assessmentId={id} back={`/team/report/${id}`} clientName={clientName} />
        )}
      </div>
    </section>
  );
}

async function Report({ id }: { id: string }) {
  const report = await getReport(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  if ("notSubmitted" in report) {
    return <div className="client-panel bg-panel p-10">This assessment has not been submitted yet.</div>;
  }
  const designed = designReport(report, templateFor(report.kind));
  const label = report.kind === "pre" ? "Pre-program report" : "Post-program report";
  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="heading-1">{report.clientName}</h1>
          <span className="tag mt-4 inline-block">{label}</span>
        </div>
        <div className="flex flex-wrap gap-3">
          <a href={`/team/report/${id}/pdf?inline=1`} target="_blank" rel="noopener" className="button-quiet md:hidden">
            Open PDF
          </a>
          <a href={`/team/report/${id}/pdf`} className="button-quiet">
            Download PDF
          </a>
        </div>
      </div>
      <ReleasePanel id={id} clientName={report.clientName} />
      {report.kind === "post" && !designed.comparison && (
        <p className="mb-6 notice text-sm">
          No submitted pre-program assessment from this cohort, so this report shows the post-program scores only.
        </p>
      )}
      {/* The page shows the same PDF that downloads, so screen and file always
          match. Phones and tablets often show only the first page of a PDF
          inside a page, so there the buttons above open it in full instead. */}
      <iframe
        src={`/team/report/${id}/pdf?inline=1#view=FitH`}
        title={`${report.clientName}, ${label.toLowerCase()}`}
        className="hidden h-[85vh] w-full border border-ink/15 bg-pinnacle-gray-blue md:block"
      />
    </>
  );
}

/** Where "Back" leads: the team page the report was opened from, if it is one; otherwise the client. */
function backTo(from: string | undefined, isAdmin: boolean): { href: string; label: string } {
  if (from && /^\/team\/[a-z0-9/-]*$/i.test(from)) {
    if (from.startsWith("/team/cohorts/")) return { href: from, label: "Cohort" };
    if (from.startsWith("/team/dashboard/clients/") || from.startsWith("/team/coaches/") || from.startsWith("/team/clients/"))
      return { href: from, label: "Client" };
    if (from === "/team/dashboard") return { href: from, label: "Dashboard" };
  }
  return isAdmin ? { href: "/team", label: "Clients" } : { href: "/team/dashboard", label: "Dashboard" };
}

async function ReportFrame({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const [session, { id }, { from }] = await Promise.all([requireTeam(), params, searchParams]);
  const isAdmin = session.role === "admin";
  const back = backTo(from, isAdmin);
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(isAdmin)} wide>
      <Link href={back.href} className="tag tag-link mb-6 gap-2">
        <span className="rotate-180">
          <Arrow />
        </span>
        {back.label}
      </Link>
      <Report id={id} />
    </Frame>
  );
}

export default function ReportPage({ params, searchParams }: PageProps<"/team/report/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ReportFrame params={params} searchParams={searchParams as Promise<{ from?: string }>} />
    </Suspense>
  );
}
