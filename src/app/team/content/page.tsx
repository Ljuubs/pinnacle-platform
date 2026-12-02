// Admins only: the assessment content and its versions. Question sets and
// narrative libraries, each with drafts; links to domains and scoring.

import Link from "next/link";
import { Suspense } from "react";

import { nextVersionLabel } from "@/lib/content/builder.ts";
import { contentOverview } from "@/lib/server/builders.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { longDate } from "../../format.ts";
import { Frame, Loading } from "../../frame.tsx";
import { field, ResultForm } from "../forms.tsx";
import { teamLinks } from "../nav.ts";
import { newLibraryDraft, newQuestionSetDraft, useForReports } from "./actions.ts";

export const metadata = { title: "Assessment content · Pinnacle" };

const heading = "mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light";
const quiet = "text-sm text-pinnacle-gray-blue underline underline-offset-4";
const day = (iso: string) => longDate(iso.slice(0, 10));

async function Overview() {
  const { sets, libraries } = await contentOverview();
  const latestSet = sets[0];
  const inUse = libraries.find((l) => l.inUse);
  return (
    <>
      <section className="mb-14">
        <h2 className={heading}>Question sets</h2>
        <p className="mb-6 text-sm text-pinnacle-gray-blue">
          A question set is locked for good the first time it is sent to anyone, so answers always match the questions
          asked. To change questions, make a draft (a copy with the next version number), edit it, then choose it when
          starting a cohort&rsquo;s pre-program campaign. Cohorts already running keep their own version.
        </p>
        <ul className="mb-6 flex flex-col gap-3">
          {sets.map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline gap-x-4">
              <Link href={`/team/content/questions/${s.id}`} className="underline underline-offset-4">
                {s.name}, version {s.version}
              </Link>
              <span className="text-sm text-pinnacle-gray-blue">
                {s.locked ? `Locked ${day(s.lockedAt!)}` : "Draft"} · {s.questionCount} questions
                {s.basedOnVersion !== null && ` · copied from version ${s.basedOnVersion}`}
                {s.campaigns > 0 && ` · used by ${s.campaigns} ${s.campaigns === 1 ? "campaign" : "campaigns"}`}
              </span>
            </li>
          ))}
        </ul>
        {latestSet && (
          <ResultForm action={newQuestionSetDraft} submit="Make a draft" className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-2">
              <span className="text-sm text-pinnacle-gray-blue">Copy from</span>
              <select name="sourceId" className={field} defaultValue={latestSet.id}>
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    Version {s.version}
                    {s.locked ? "" : " (draft)"}
                  </option>
                ))}
              </select>
            </label>
          </ResultForm>
        )}
      </section>

      <section className="mb-14">
        <h2 className={heading}>Narrative libraries</h2>
        <p className="mb-6 text-sm text-pinnacle-gray-blue">
          Reports take their narratives from the library in use. To change wording, make a draft, edit it, then publish
          it: publishing locks it for good and every report not yet released switches to it. Released reports are frozen
          copies and never change.
        </p>
        <ul className="mb-6 flex flex-col gap-3">
          {libraries.map((l) => (
            <li key={l.id} className="flex flex-wrap items-baseline gap-x-4">
              <Link href={`/team/content/narratives/${l.id}`} className="underline underline-offset-4">
                {l.name} {l.version}
              </Link>
              <span className="text-sm text-pinnacle-gray-blue">
                {l.inUse ? "In use for reports" : l.published ? `Published ${day(l.publishedAt!)}` : "Draft"}
                {l.basedOnVersion !== null && ` · copied from ${l.basedOnVersion}`}
              </span>
              {l.published && !l.inUse && (
                <form action={useForReports}>
                  <input type="hidden" name="libraryId" value={l.id} />
                  <button type="submit" className={quiet}>
                    Use for reports instead
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {inUse && (
          <ResultForm action={newLibraryDraft} submit="Make a draft" className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-2">
              <span className="text-sm text-pinnacle-gray-blue">Copy from</span>
              <select name="sourceId" className={field} defaultValue={inUse.id}>
                {libraries.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.version}
                    {l.inUse ? " (in use)" : l.published ? "" : " (draft)"}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm text-pinnacle-gray-blue">New version</span>
              <input
                name="version"
                className={`${field} w-32`}
                defaultValue={nextVersionLabel(
                  libraries.map((l) => l.version),
                  inUse.version,
                )}
                required
              />
            </label>
          </ResultForm>
        )}
      </section>

      <section>
        <h2 className={heading}>Domains and scoring</h2>
        <ul className="flex flex-col gap-3">
          <li>
            <Link href="/team/content/domains" className="underline underline-offset-4">
              Domains
            </Link>
            <span className="ml-4 text-sm text-pinnacle-gray-blue">The 17 domains by section; rename a domain.</span>
          </li>
          <li>
            <Link href="/team/content/scoring" className="underline underline-offset-4">
              Scoring settings
            </Link>
            <span className="ml-4 text-sm text-pinnacle-gray-blue">The formula, the five score ranges and the answer scale.</span>
          </li>
        </ul>
      </section>
    </>
  );
}

async function ContentFrame() {
  const session = await requireAdmin();
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <h1 className="mb-8 text-3xl font-light">Assessment content</h1>
      <Overview />
    </Frame>
  );
}

export default function ContentPage() {
  return (
    <Suspense fallback={<Loading />}>
      <ContentFrame />
    </Suspense>
  );
}
