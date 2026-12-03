import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { getSurvey, NotFoundError } from "@/lib/server/assessments.ts";
import { requireClient } from "@/lib/server/session.ts";

import { signOut } from "../../../actions.ts";
import { kindLabel } from "../../../format.ts";
import { Loading, Logo } from "../../../frame.tsx";
import { saveAnswers, submitAnswers } from "../../actions.ts";
import { SurveyForm, type Statement } from "./survey-form.tsx";

export const metadata = { title: "Assessment · Pinnacle" };

async function Survey({ params }: { params: Promise<{ id: string }> }) {
  await requireClient();
  const { id } = await params;
  const survey = await getSurvey(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  if (survey.completed) redirect("/portal");
  // Clients never see which section or domain a statement belongs to (Mike,
  // 3 Dec 2026), so section names stay on the server: the page gets only the
  // statements, in order.
  const statements: Statement[] = survey.sections.flatMap((s) =>
    s.questions.map((q) => ({
      code: q.code,
      text: q.text,
      needsStem: s.needsStem,
    })),
  );
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4 px-5 py-6 sm:px-10 md:px-[4.5rem] md:py-10">
        <Link href="/portal" aria-label="Pinnacle: your assessments">
          <Logo className="w-28 md:w-[8.25rem]" />
        </Link>
        <nav className="flex items-center gap-6 text-sm text-muted">
          <span className="hidden sm:inline">Summit {kindLabel(survey.kind).toLowerCase()} assessment</span>
          <Link href="/portal" className="link">
            Save and finish later
          </Link>
          <form action={signOut}>
            <button type="submit" className="link">
              Sign out
            </button>
          </form>
        </nav>
      </header>
      <SurveyForm
        statements={statements}
        saved={survey.saved}
        action={submitAnswers.bind(null, survey.id)}
        save={saveAnswers.bind(null, survey.id)}
      />
    </>
  );
}

export default function SurveyPage({ params }: PageProps<"/portal/survey/[id]">) {
  return (
    <div className="surface-dark relative flex min-h-full flex-1 flex-col overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-[26rem] -right-16 hidden h-[44rem] w-[32rem] bg-[url('/report/how-to-read.jpg')] bg-cover opacity-80 lg:block"
      />
      <Suspense fallback={<Loading />}>
        <Survey params={params} />
      </Suspense>
    </div>
  );
}
