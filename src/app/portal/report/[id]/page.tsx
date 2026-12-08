// A released report, read page by page in the portal (see report-viewer.tsx).
// The pages come from the same frozen PDF as the download, through
// /released/[id], which the database guards: a client reaches only their own
// released reports.

import { notFound } from "next/navigation";
import { Suspense } from "react";

import { myReports } from "@/lib/server/releases.ts";
import { requireClient } from "@/lib/server/session.ts";

import { Loading } from "../../../frame.tsx";
import { ReaderShell } from "../../../reader-shell.tsx";

export const metadata = { title: "Your report · Pinnacle" };

async function Report({ params }: { params: Promise<{ id: string }> }) {
  await requireClient();
  const { id } = await params;
  const report = (await myReports()).find((r) => r.id === id);
  if (!report) notFound();
  return (
    <ReaderShell
      title={`Summit ${report.kind === "pre" ? "Pre-Program" : "Post-Program"} Profile`}
      pdf={`/released/${report.id}`}
      download={`/released/${report.id}?download=1`}
      back="/portal"
      backLabel="Your assessments"
    />
  );
}

export default function ReportPage({ params }: PageProps<"/portal/report/[id]">) {
  return (
    <div className="surface-dark flex h-dvh min-h-[36rem] flex-col">
      <Suspense fallback={<Loading />}>
        <Report params={params} />
      </Suspense>
    </div>
  );
}
