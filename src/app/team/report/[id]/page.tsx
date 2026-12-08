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
import { ReleaseButton } from "../../notify.tsx";
import { WithdrawButton } from "../../undoable.tsx";

export const metadata = { title: "Report · Pinnacle" };

async function ReleasePanel({ id, clientName, isAdmin }: { id: string; clientName: string; isAdmin: boolean }) {
  const releases = await releasesOf(id);
  const current = releases.find((r) => !r.withdrawnAt);
  const withdrawn = releases.filter((r) => r.withdrawnAt);
  return (
    <section className="mb-6 notice text-sm">
      {current ? (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <span className="min-w-0 flex-1 basis-72">
            Released to {clientName} on {longDate(current.releasedAt)}. They see the frozen copy made at release.
          </span>
          {isAdmin && (
            <span className="flex flex-wrap gap-3">
              <a href={`/released/${current.id}`} className="button-quiet" target="_blank" rel="noopener">
                View the released copy
              </a>
              <WithdrawButton releaseId={current.id} clientName={clientName} />
            </span>
          )}
        </div>
      ) : isAdmin ? (
        <div className="flex flex-col gap-4">
          <span>
            Not yet released. {clientName} sees this report only once it is released, as a frozen copy of it as it
            stands now, and is told by email.
          </span>
          <ReleaseButton assessmentId={id} back={`/team/report/${id}`} />
        </div>
      ) : (
        <span>Not yet released to {clientName}.</span>
      )}
      {withdrawn.map((r) => (
        <p key={r.id} className="mt-2 text-muted">
          A copy released {longDate(r.releasedAt)} was withdrawn {longDate(r.withdrawnAt!)}.
        </p>
      ))}
    </section>
  );
}

async function Report({ id, isAdmin }: { id: string; isAdmin: boolean }) {
  const report = await getReport(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  if ("notSubmitted" in report) {
    return <p>This assessment has not been submitted yet.</p>;
  }
  if ("nothingOpen" in report) {
    return (
      <>
        <ReleasePanel id={id} clientName={report.clientName} isAdmin={isAdmin} />
        <p className="text-muted">
          No report sections have been opened to you for {report.clientName}. An Admin chooses which sections each coach
          or therapist can see.
        </p>
      </>
    );
  }
  const designed = designReport(report, templateFor(report.kind));
  const label = `${report.kind}-program report`;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-muted">
          {report.clientName} · {label}
        </p>
        <a href={`/team/report/${id}/pdf`} className="button-quiet">
          Download PDF
        </a>
      </div>
      <ReleasePanel id={id} clientName={report.clientName} isAdmin={isAdmin} />
      {report.kind === "post" && !designed.comparison && (
        <p className="mb-6 notice text-sm text-muted">
          {report.clientName} has no submitted pre-program assessment from this cohort, so this report shows the
          post-program scores only.
        </p>
      )}
      {!report.complete && (
        <p className="mb-6 notice text-sm text-muted">
          Showing only the sections an Admin has opened to you for this client.
        </p>
      )}
      {/* The report opens full screen, page by page, so it is large enough to read (Mike, 8 Dec 2026). It shows
          the same PDF that downloads, so screen and file always match. */}
      <Link
        href={`/team/report/${id}/read`}
        className="surface-dark relative flex min-h-72 flex-col justify-between overflow-hidden px-8 pb-7 pt-8 sm:px-10"
      >
        <p className="relative flex items-center gap-2.5 text-xs text-muted">
          <span className="marker" aria-hidden />
          Summit {report.kind === "pre" ? "pre-program" : "post-program"} profile
        </p>
        <div className="relative mt-10">
          <p className="heading-2 mb-3 !text-[2rem]">{report.clientName}</p>
          <p className="max-w-md text-sm text-muted">
            Read it full screen, page by page, as {report.clientName.split(/\s+/)[0]} reads a released report.
          </p>
        </div>
        <span className="relative mt-8 flex items-center justify-between border-t border-ink/15 pt-4 text-sm font-medium">
          Read the report <span aria-hidden>→</span>
        </span>
      </Link>
      <footer className="mt-4 text-xs text-muted">
        Scores use formula {designed.formulaVersion}; narratives from {designed.libraryVersion}; fixed text from
        template {designed.templateVersion}. Each time this report is shown, the scores are worked out again from the
        raw answers and checked against the stored ones.
      </footer>
    </>
  );
}

async function ReportFrame({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([requireTeam(), params]);
  return (
    <Frame
      name={session.displayName ?? session.email}
      role={session.role}
      links={teamLinks(session.role === "admin")}
      wide
    >
      <main>
        <p className="mb-6 text-sm">
          <Link href="/team" className="text-muted link">
            All clients
          </Link>
        </p>
        <Report id={id} isAdmin={session.role === "admin"} />
      </main>
    </Frame>
  );
}

export default function ReportPage({ params }: PageProps<"/team/report/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <ReportFrame params={params} />
    </Suspense>
  );
}
