import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { getSurvey, NotFoundError } from "@/lib/server/assessments.ts";
import { requireClient } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../../frame.tsx";
import { kindLabel } from "../../../format.ts";
import { saveAnswers, submitAnswers } from "../../actions.ts";
import { SurveyForm } from "./survey-form.tsx";

export const metadata = { title: "Assessment · Pinnacle" };

async function Survey({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireClient();
  const { id } = await params;
  const survey = await getSurvey(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  if (survey.completed) redirect("/portal");
  return (
    <Frame name={session.displayName ?? session.email} role="client">
      <h1 className="mb-8 text-3xl font-light">{kindLabel(survey.kind)} assessment</h1>
      <SurveyForm
        sections={survey.sections}
        saved={survey.saved}
        action={submitAnswers.bind(null, survey.id)}
        save={saveAnswers.bind(null, survey.id)}
      />
    </Frame>
  );
}

export default function SurveyPage({ params }: PageProps<"/portal/survey/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Survey params={params} />
    </Suspense>
  );
}
