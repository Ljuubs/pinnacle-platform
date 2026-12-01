import Link from "next/link";
import { Suspense } from "react";

import { myAssessments } from "@/lib/server/assessments.ts";
import { myReports } from "@/lib/server/releases.ts";
import { requireClient } from "@/lib/server/session.ts";

import { Frame, Loading } from "../frame.tsx";
import { kindLabel, longDate } from "../format.ts";

export const metadata = { title: "Your assessments · Pinnacle" };

async function Portal({ searchParams }: { searchParams: Promise<{ submitted?: string }> }) {
  const session = await requireClient();
  const [assessments, reports, { submitted }] = await Promise.all([myAssessments(), myReports(), searchParams]);
  const reportFor = new Map(reports.map((r) => [r.assignmentId, r]));
  return (
    <Frame name={session.displayName ?? session.email} role="client">
      <h1 className="mb-8 text-3xl font-light">Your assessments</h1>
      {submitted && (
        <p role="status" className="mb-8 border-l-2 border-pinnacle-violet pl-3">
          Thank you. Your answers have been received.
        </p>
      )}
      {assessments.length === 0 && <p className="text-pinnacle-gray-blue">There is nothing for you to complete at present.</p>}
      <ul className="flex flex-col gap-6">
        {assessments.map((a) => (
          <li key={a.id} className="border-t border-pinnacle-gray-blue/40 pt-5">
            <h2 className="mb-2 text-xl font-light">{kindLabel(a.kind)} assessment</h2>
            {a.completedAt && reportFor.has(a.id) ? (
              <>
                <p className="mb-3 text-pinnacle-gray-blue">
                  Submitted {longDate(a.completedAt)}. Your report is ready.
                </p>
                <p className="flex flex-wrap gap-x-6 gap-y-2">
                  <a href={`/released/${reportFor.get(a.id)!.id}`} className="underline underline-offset-4">
                    Read your report
                  </a>
                  <a href={`/released/${reportFor.get(a.id)!.id}?download=1`} className="text-pinnacle-gray-blue underline underline-offset-4">
                    Download it as a PDF
                  </a>
                </p>
              </>
            ) : a.completedAt ? (
              <p className="text-pinnacle-gray-blue">
                Submitted {longDate(a.completedAt)}. Your report will be shared with you here once the Pinnacle team has
                reviewed it.
              </p>
            ) : (
              <>
                <p className="mb-3 text-pinnacle-gray-blue">
                  {a.answered > 0
                    ? `${a.answered} of ${a.total} statements answered. Your answers are saved as you go.`
                    : `${a.total} statements. Your answers are saved as you go, so you can stop and return at any time.`}
                  {a.dueOn && ` Please complete it by ${longDate(a.dueOn)}.`}
                </p>
                <Link href={`/portal/survey/${a.id}`} className="underline underline-offset-4">
                  {a.answered > 0 ? "Continue" : "Begin"}
                </Link>
              </>
            )}
          </li>
        ))}
      </ul>
      {!session.twoFactorSetUp && (
        <p className="mt-14 text-sm text-pinnacle-gray-blue">
          For extra protection, you can{" "}
          <Link href="/two-factor" className="underline underline-offset-4">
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
