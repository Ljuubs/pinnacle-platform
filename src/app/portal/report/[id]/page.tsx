// A released report, read page by page in the portal (see report-viewer.tsx).
// The pages come from the same frozen PDF as the download, through
// /released/[id], which the database guards: a client reaches only their own
// released reports.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { myReports } from "@/lib/server/releases.ts";
import { requireClient } from "@/lib/server/session.ts";

import { Loading, Logo } from "../../../frame.tsx";
import { ReportViewer } from "../../../report-viewer.tsx";

export const metadata = { title: "Your report · Pinnacle" };

async function Report({ params }: { params: Promise<{ id: string }> }) {
  await requireClient();
  const { id } = await params;
  const report = (await myReports()).find((r) => r.id === id);
  if (!report) notFound();
  const title = `Summit ${report.kind === "pre" ? "Pre-Program" : "Post-Program"} Profile`;
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-6 sm:px-10 md:px-[4.5rem] md:py-8">
        <Link href="/portal" aria-label="Pinnacle: your assessments">
          <Logo className="w-28 md:w-[8.25rem]" />
        </Link>
        <nav className="flex items-center gap-6 text-sm text-muted">
          <Link href="/portal" className="link">
            Your assessments
          </Link>
          <a href={`/released/${report.id}?download=1`} className="link">
            Download PDF
          </a>
        </nav>
      </header>
      <main className="flex flex-1 flex-col px-3 pb-8 sm:px-10 md:px-[4.5rem]">
        <h1 className="sr-only">{title}</h1>
        <ReportViewer url={`/released/${report.id}`} title={title} />
      </main>
    </>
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
