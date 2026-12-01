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
import { withdrawRelease } from "../../actions.ts";
import { teamLinks } from "../../nav.ts";
import { ReleaseButton } from "../../notify.tsx";

export const metadata = { title: "Report · Pinnacle" };

async function ReleasePanel({ id, clientName, isAdmin }: { id: string; clientName: string; isAdmin: boolean }) {
  const releases = await releasesOf(id);
  const current = releases.find((r) => !r.withdrawnAt);
  const withdrawn = releases.filter((r) => r.withdrawnAt);
  return (
    <section className="mb-6 border-l-2 border-pinnacle-violet pl-3 text-sm">
      {current ? (
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
          <span>
            Released to {clientName} on {longDate(current.releasedAt)}. They see the frozen copy made at release.
          </span>
          {isAdmin && (
            <>
              <a href={`/released/${current.id}`} className="underline underline-offset-4">
                View the released copy
              </a>
              <form action={withdrawRelease}>
                <input type="hidden" name="releaseId" value={current.id} />
                <input type="hidden" name="back" value={`/team/report/${id}`} />
                <button type="submit" className="text-pinnacle-gray-blue underline underline-offset-4">
                  Withdraw from the client
                </button>
              </form>
            </>
          )}
        </div>
      ) : isAdmin ? (
        <div className="flex flex-col gap-2">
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
        <p key={r.id} className="mt-2 text-pinnacle-gray-blue">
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
      <p className="text-pinnacle-gray-blue">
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
        <p className="text-sm text-pinnacle-gray-blue">
          {report.clientName} · {label}
        </p>
        <a
          href={`/team/report/${id}/pdf`}
          className="border border-pinnacle-light/60 px-4 py-2 text-sm hover:bg-pinnacle-light hover:text-pinnacle-black"
        >
          Download PDF
        </a>
      </div>
      <ReleasePanel id={id} clientName={report.clientName} isAdmin={isAdmin} />
      {report.kind === "post" && !designed.comparison && (
        <p className="mb-6 border-l-2 border-pinnacle-violet pl-3 text-sm text-pinnacle-gray-blue">
          {report.clientName} has no submitted pre-program assessment from this cohort, so this report shows the
          post-program scores only.
        </p>
      )}
      {!report.complete && (
        <p className="mb-6 border-l-2 border-pinnacle-violet pl-3 text-sm text-pinnacle-gray-blue">
          Showing only the sections an Admin has opened to you for this client.
        </p>
      )}
      {/* The page shows the same PDF that downloads, so screen and file always match. */}
      <iframe
        src={`/team/report/${id}/pdf?inline=1#view=FitH`}
        title={`${report.clientName} · ${label}`}
        className="h-[85vh] w-full border border-pinnacle-gray-blue/40 bg-pinnacle-gray-blue"
      />
      <footer className="mt-4 text-xs text-pinnacle-gray-blue">
        Scores use formula {designed.formulaVersion}; narratives from {designed.libraryVersion}; fixed text from template{" "}
        {designed.templateVersion}. Each time this report is shown, the scores are worked out again from the raw answers
        and checked against the stored ones.
      </footer>
    </>
  );
}

async function ReportFrame({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([requireTeam(), params]);
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(session.role === "admin")} wide>
      <main>
        <p className="mb-6 text-sm">
          <Link href="/team" className="text-pinnacle-gray-blue underline underline-offset-4">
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
