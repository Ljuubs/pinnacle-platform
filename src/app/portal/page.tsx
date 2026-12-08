import Link from "next/link";
import { Suspense } from "react";

import { myAssessments } from "@/lib/server/assessments.ts";
import { myReports } from "@/lib/server/releases.ts";
import { requireClient } from "@/lib/server/session.ts";

import { Frame, Loading } from "../frame.tsx";
import { kindLabel, longDate } from "../format.ts";

export const metadata = { title: "Your assessments · Pinnacle" };

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] ?? "";

function lede(assessments: { id: string; completedAt: string | null }[], reportFor: Map<string, unknown>): string {
  if (assessments.length === 0) return "There is nothing for you to complete at present.";
  if (assessments.some((a) => a.completedAt && reportFor.has(a.id))) return "Your report is ready to read.";
  if (assessments.some((a) => !a.completedAt))
    return "Your assessment is ready for you, whenever you have a quiet moment.";
  return "Your report is being prepared.";
}

async function Portal({ searchParams }: { searchParams: Promise<{ submitted?: string }> }) {
  const session = await requireClient();
  const [assessments, reports, { submitted }] = await Promise.all([myAssessments(), myReports(), searchParams]);
  const reportFor = new Map(reports.map((r) => [r.assignmentId, r]));
  return (
    <Frame name={session.displayName ?? session.email} role="client">
      <p className="eyebrow mb-5 !text-muted">Summit</p>
      <h1 className="heading-1 mb-5 sm:!text-[4.5rem]">Welcome, {firstName(session.displayName)}</h1>
      <p className="mb-14 max-w-xl text-base text-muted">{lede(assessments, reportFor)}</p>
      {submitted && (
        <p role="status" className="notice mb-10">
          Thank you. Your answers have been received.
        </p>
      )}
      <ul className="grid max-w-5xl gap-6 md:grid-cols-2">
        {assessments.map((a) => {
          const report = reportFor.get(a.id);
          const light = Boolean(a.completedAt && report);
          return (
            <li
              key={a.id}
              className={`relative flex min-h-64 flex-col overflow-hidden px-8 pb-7 pt-8 ${light ? "surface-light order-first" : "surface-dark"}`}
            >
              {!a.completedAt && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute -bottom-40 -right-10 h-96 w-80 bg-[url('/report/how-to-read.jpg')] bg-cover opacity-90"
                />
              )}
              <p className="relative mb-6 flex items-center gap-2.5 text-xs text-muted">
                <span className="marker" aria-hidden />
                {kindLabel(a.kind)}
                {report && a.completedAt ? ` · Submitted ${longDate(a.completedAt)}` : " assessment"}
              </p>
              {report && a.completedAt ? (
                <>
                  <h2 className="heading-2 relative mb-3 !text-[2rem]">
                    Summit
                    <br />
                    {a.kind === "pre" ? "Pre-Program" : "Post-Program"} Profile
                  </h2>
                  <p className="relative mb-10 max-w-xs text-sm text-muted">
                    Your report is ready. Take your time with it.
                  </p>
                  <div className="relative mt-auto flex flex-wrap items-center justify-between gap-4 border-t border-ink/10 pt-4 text-sm">
                    <Link
                      href={`/portal/report/${report.id}`}
                      className="flex flex-1 items-center justify-between font-medium"
                    >
                      Read your report <span aria-hidden>→</span>
                    </Link>
                  </div>
                  <a
                    href={`/released/${report.id}?download=1`}
                    className="link relative mt-1 inline-flex min-h-11 items-center self-start text-sm text-muted"
                  >
                    Download it as a PDF
                  </a>
                </>
              ) : a.completedAt ? (
                <>
                  <h2 className="heading-2 relative mb-3 !text-[2rem]">Answers received</h2>
                  <p className="relative mb-10 max-w-xs text-sm text-muted">
                    Submitted {longDate(a.completedAt)}. Your report will be shared with you here once the Pinnacle team
                    has reviewed it.
                  </p>
                </>
              ) : (
                <>
                  <h2 className="heading-2 relative mb-3 !text-[2rem]">
                    {a.answered > 0 ? (
                      <>
                        Continue where
                        <br />
                        you left off
                      </>
                    ) : (
                      <>
                        Your {kindLabel(a.kind).toLowerCase()}
                        <br />
                        assessment
                      </>
                    )}
                  </h2>
                  {a.answered > 0 ? (
                    <div className="relative max-w-xs">
                      <div className="relative mb-2 mt-3 h-0.5 bg-ink/15">
                        <div
                          className="absolute inset-y-0 left-0 bg-pinnacle-violet"
                          style={{ width: `${(a.answered / a.total) * 100}%` }}
                        />
                      </div>
                      <p className="text-xs text-muted">
                        {a.answered} of {a.total} answered. Your answers are saved as you go.
                      </p>
                    </div>
                  ) : (
                    <p className="relative max-w-xs text-sm text-muted">
                      {a.total} statements, one at a time. Your answers are saved as you go, so you can stop and return
                      at any time.
                    </p>
                  )}
                  {a.dueOn && (
                    <p className="relative mt-3 text-xs text-muted">Please complete it by {longDate(a.dueOn)}.</p>
                  )}
                  <Link
                    href={`/portal/survey/${a.id}`}
                    className="relative mt-auto flex items-center justify-between border-t border-ink/15 pt-4 text-sm font-medium"
                  >
                    {a.answered > 0 ? "Continue" : "Begin"} <span aria-hidden>→</span>
                  </Link>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {!session.twoFactorSetUp && (
        <p className="mt-14 text-sm text-muted">
          For extra protection, you can{" "}
          <Link href="/two-factor" className="link text-ink">
            add two-factor login
          </Link>{" "}
          with an authenticator app.
        </p>
      )}
    </Frame>
  );
}

export default function PortalPage({ searchParams }: PageProps<"/portal">) {
  return (
    <Suspense fallback={<Loading />}>
      <Portal searchParams={searchParams as Promise<{ submitted?: string }>} />
    </Suspense>
  );
}
