import Link from "next/link";
import { Suspense } from "react";

import { myAssessments } from "@/lib/server/assessments.ts";
import { requireClient } from "@/lib/server/session.ts";

import { Frame, Loading } from "../frame.tsx";
import { kindLabel, longDate } from "../format.ts";

export const metadata = { title: "Your assessments · Pinnacle" };

async function Portal({ searchParams }: { searchParams: Promise<{ submitted?: string }> }) {
  const session = await requireClient();
  const [assessments, { submitted }] = await Promise.all([myAssessments(), searchParams]);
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
            {a.completedAt ? (
              <p className="text-pinnacle-gray-blue">
                Submitted {longDate(a.completedAt)}. Your report will be shared with you here once the Pinnacle team has
                reviewed it.
              </p>
            ) : (
              <Link href={`/portal/survey/${a.id}`} className="underline underline-offset-4">
                Begin
              </Link>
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
