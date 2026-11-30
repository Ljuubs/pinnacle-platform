import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { describeRange } from "@/lib/assessments/build.ts";
import { getReport, NotFoundError } from "@/lib/server/assessments.ts";

import { kindLabel, longDate } from "../../format.ts";

export const metadata = { title: "Report · Pinnacle" };

async function Report({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await getReport(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  if ("notSubmitted" in report) {
    return (
      <p>
        This assessment has not been submitted yet.{" "}
        <Link href={`/demo/survey/${id}`} className="underline underline-offset-4">
          Take the survey
        </Link>
      </p>
    );
  }
  return (
    <>
      <header className="mb-12">
        <h1 className="mb-2 text-3xl font-light">{kindLabel(report.kind)} report</h1>
        <p className="text-pinnacle-gray-blue">
          {report.clientName} · submitted {longDate(report.completedAt)}
        </p>
      </header>

      {report.sections.map((section) => (
        <section key={section.name} className="mb-14">
          <h2 className="mb-8 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">{section.name}</h2>
          <div className="flex flex-col gap-10">
            {section.domains.map((d) => (
              <article key={d.id}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
                  <h3 className="text-xl font-light">{d.name}</h3>
                  <p>
                    <span className="text-2xl">{d.displayScore}</span>
                    <span className="text-pinnacle-gray-blue"> / 100</span>
                  </p>
                </div>
                <p className="mb-3 text-sm text-pinnacle-gray-blue">
                  Score range {d.range} of 5 ({describeRange(d.range)})
                  {!d.highScoreIsHealthy && ". For this domain a higher score is the end to watch"}
                </p>
                <p className="leading-relaxed">{d.narrative}</p>
              </article>
            ))}
          </div>
        </section>
      ))}

      <section className="mb-14">
        <h2 className="mb-6 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light">Appendix: answers</h2>
        <table className="w-full text-left text-sm">
          <thead className="text-pinnacle-gray-blue">
            <tr>
              <th className="py-2 pr-3 font-normal">#</th>
              <th className="py-2 pr-3 font-normal">Statement</th>
              <th className="py-2 font-normal">Answer</th>
            </tr>
          </thead>
          <tbody>
            {report.appendix.map((item, i) => (
              <tr key={item.code} className="border-t border-pinnacle-gray-blue/20 align-top">
                <td className="py-2 pr-3 text-pinnacle-gray-blue">{i + 1}</td>
                <td className="py-2 pr-3">
                  {item.text}
                  <span className="block text-xs text-pinnacle-gray-blue">{item.domain}</span>
                </td>
                <td className="py-2">{item.answer}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className="text-xs text-pinnacle-gray-blue">
        Scores use formula {report.formulaVersion}; narratives from {report.libraryVersion}. Each time this page is
        shown, the scores are worked out again from the raw answers and checked against the stored ones.
      </footer>
    </>
  );
}

export default function ReportPage({ params }: PageProps<"/demo/report/[id]">) {
  return (
    <main>
      <p className="mb-6 text-sm">
        <Link href="/demo" className="text-pinnacle-gray-blue underline underline-offset-4">
          All fake clients
        </Link>
      </p>
      <Suspense fallback={<p className="text-pinnacle-gray-blue">Loading…</p>}>
        <Report params={params} />
      </Suspense>
    </main>
  );
}
