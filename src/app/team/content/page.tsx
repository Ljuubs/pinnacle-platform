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

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";
const quiet = "text-sm text-muted link";
const day = (iso: string) => longDate(iso.slice(0, 10));

async function Overview() {
  const { sets, libraries } = await contentOverview();
  const latestSet = sets[0];
  const inUse = libraries.find((l) => l.inUse);
  return (
    <>
      <section className="mb-14">
        <h2 className={heading}>Question sets</h2>
        <p className="mb-6 text-sm text-muted">
          A question set is locked for good the first time it is sent to anyone, so answers always match the questions
          asked. To change questions, make a draft (a copy with the next version number), edit it, then choose it when
          starting a cohort&rsquo;s pre-program campaign. Cohorts already running keep their own version.
        </p>
        <ul className="mb-6 flex flex-col gap-3">
          {sets.map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline gap-x-4">
              <Link href={`/team/content/questions/${s.id}`} className="link">
                {s.name}, version {s.version}
              </Link>
              <span className="text-sm text-muted">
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
              <span className="text-sm text-muted">Copy from</span>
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
        <p className="mb-6 text-sm text-muted">
          Reports take their narratives from the library in use. Open a library to change any narrative at any time; a
          change to the library in use applies straight away to every report not yet released. For a larger rewrite,
          make a draft, edit it, then publish it. Released reports are frozen copies and never change.
        </p>
        <ul className="mb-6 flex flex-col gap-3">
          {libraries.map((l) => (
            <li key={l.id} className="flex flex-wrap items-baseline gap-x-4">
              <Link href={`/team/content/narratives/${l.id}`} className="link">
                {l.name} {l.version}
              </Link>
              <span className="text-sm text-muted">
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
              <span className="text-sm text-muted">Copy from</span>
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
              <span className="text-sm text-muted">New version</span>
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
            <Link href="/team/content/domains" className="link">
              Domains
            </Link>
            <span className="ml-4 text-sm text-muted">The 17 domains by section; rename a domain.</span>
          </li>
          <li>
            <Link href="/team/content/scoring" className="link">
              Scoring settings
            </Link>
            <span className="ml-4 text-sm text-muted">The formula, the five score ranges and the answer scale.</span>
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
      <p className="eyebrow mb-4">Settings</p>
      <h1 className="mb-10 heading-1">Assessment content</h1>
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
