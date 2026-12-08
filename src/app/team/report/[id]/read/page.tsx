// The team's full-screen reader for a report (see reader-shell.tsx): the same
// PDF as the report page's download, under the same access rules (a coach
// sees only the sections an Admin has opened to them).

import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getReport, NotFoundError } from "@/lib/server/assessments.ts";

import { Loading } from "../../../../frame.tsx";
import { ReaderShell } from "../../../../reader-shell.tsx";

export const metadata = { title: "Report · Pinnacle" };

async function Reader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await getReport(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  if ("notSubmitted" in report || "nothingOpen" in report) notFound();
  return (
    <ReaderShell
      title={`${report.clientName} · ${report.kind === "pre" ? "Pre-Program" : "Post-Program"} Profile`}
      pdf={`/team/report/${id}/pdf?inline=1`}
      download={`/team/report/${id}/pdf`}
      back={`/team/report/${id}`}
      backLabel="Back to the report page"
    />
  );
}

export default function ReaderPage({ params }: PageProps<"/team/report/[id]/read">) {
  return (
    <div className="surface-dark flex h-dvh min-h-[36rem] flex-col">
      <Suspense fallback={<Loading />}>
        <Reader params={params} />
      </Suspense>
    </div>
  );
}
