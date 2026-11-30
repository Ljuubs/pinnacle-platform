import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { getSurvey, NotFoundError } from "@/lib/server/assessments.ts";

import { submitAnswers } from "../../actions.ts";
import { kindLabel } from "../../format.ts";
import { SurveyForm } from "./survey-form.tsx";

export const metadata = { title: "Survey · Pinnacle" };

async function Survey({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const survey = await getSurvey(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  if (survey.completed) redirect(`/demo/report/${survey.id}`);
  return (
    <>
      <h1 className="mb-2 text-3xl font-light">{kindLabel(survey.kind)} assessment</h1>
      <p className="mb-8 text-pinnacle-gray-blue">{survey.clientName}</p>
      <SurveyForm sections={survey.sections} action={submitAnswers.bind(null, survey.id)} />
    </>
  );
}

export default function SurveyPage({ params }: PageProps<"/demo/survey/[id]">) {
  return (
    <main>
      <Suspense fallback={<p className="text-pinnacle-gray-blue">Loading…</p>}>
        <Survey params={params} />
      </Suspense>
    </main>
  );
}
