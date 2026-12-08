// The full-screen frame a report is read in: black, edge to edge, with only
// the logo, a way back and the PDF download around the pages, so the pages
// get as much of the screen as possible (Mike, 8 Dec 2026: the report was
// too small inside the dashboard).

import Link from "next/link";

import { Logo } from "./frame.tsx";
import { ReportViewer } from "./report-viewer.tsx";

export function ReaderShell({
  title,
  pdf,
  download,
  back,
  backLabel,
}: {
  title: string;
  /** Where the PDF to show comes from. */
  pdf: string;
  /** The download link for the same PDF. */
  download: string;
  back: string;
  backLabel: string;
}) {
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-5 sm:px-10 md:px-[4.5rem]">
        <Link href={back} aria-label={`Pinnacle: ${backLabel.toLowerCase()}`}>
          <Logo className="w-28 md:w-[7.5rem]" />
        </Link>
        <p className="order-last hidden text-sm text-muted lg:order-none lg:block">{title}</p>
        <nav className="flex items-center gap-6 text-sm text-muted">
          <Link href={back} className="link">
            {backLabel}
          </Link>
          <a href={download} className="link">
            Download PDF
          </a>
        </nav>
      </header>
      <main className="flex min-h-0 flex-1 flex-col px-3 pb-5 sm:px-10 md:px-[4.5rem]">
        <h1 className="sr-only">{title}</h1>
        <ReportViewer url={pdf} title={title} />
      </main>
    </>
  );
}
