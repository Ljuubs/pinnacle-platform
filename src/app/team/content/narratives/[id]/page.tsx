// Admins only: one narrative library, 17 domains × 5 score ranges. A draft
// can be edited and published; a published library is shown as it is.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LIMITS, rangeLabel } from "@/lib/content/builder.ts";
import { getLibrary, NotFoundError, type LibraryDetail } from "@/lib/server/builders.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { longDate } from "../../../../format.ts";
import { Frame, Loading } from "../../../../frame.tsx";
import { field, ResultForm } from "../../../forms.tsx";
import { teamLinks } from "../../../nav.ts";
import { discardLibraryDraft, publishAndUse, saveNarrative, useForReports } from "../../actions.ts";

export const metadata = { title: "Narrative library · Pinnacle" };

const heading = "mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light";
const RANGES = [1, 2, 3, 4, 5] as const;

type Library = LibraryDetail & { narratives: (domainId: string, range: number) => string };

function Narratives({ library }: { library: Library }) {
  return (
    <>
      {library.sections.map((s) => (
        <section key={s.id} className="mb-12">
          <h2 className={heading}>{s.name}</h2>
          {s.domains.map((d) => (
            <article key={d.id} className="mb-10">
              <h3 className="mb-4 text-xl font-light">{d.name}</h3>
              <div className="flex flex-col gap-6">
                {RANGES.map((r) => {
                  const body = library.narratives(d.id, r);
                  return library.published ? (
                    <div key={r}>
                      <p className="mb-1 text-xs text-pinnacle-gray-blue">Score {rangeLabel(r)}</p>
                      <p className="text-sm leading-relaxed">{body}</p>
                    </div>
                  ) : (
                    <ResultForm key={r} action={saveNarrative} submit="Save" className="flex flex-col gap-2">
                      <input type="hidden" name="libraryId" value={library.id} />
                      <input type="hidden" name="domainId" value={d.id} />
                      <input type="hidden" name="range" value={r} />
                      <label className="flex flex-col gap-2">
                        <span className="text-xs text-pinnacle-gray-blue">Score {rangeLabel(r)}</span>
                        <textarea name="body" defaultValue={body} rows={6} maxLength={LIMITS.narrative} required className={`${field} text-sm`} />
                      </label>
                    </ResultForm>
                  );
                })}
              </div>
            </article>
          ))}
        </section>
      ))}
    </>
  );
}

async function Library({ id }: { id: string }) {
  const detail = await getLibrary(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const byDomain = new Map(detail.sections.flatMap((s) => Object.entries(s.narratives)));
  const library: Library = { ...detail, narratives: (domain: string, range: number) => byDomain.get(domain)?.[range - 1] ?? "" };
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/team/content" className="underline underline-offset-4">
          Assessment content
        </Link>
      </p>
      <h1 className="mb-2 text-3xl font-light">
        {library.name} {library.version}
      </h1>
      <p className="mb-6 text-sm text-pinnacle-gray-blue">
        {library.inUse ? "In use for reports" : library.published ? `Published ${longDate(library.publishedAt!.slice(0, 10))}` : "Draft"}
        {library.basedOnVersion !== null && ` · copied from ${library.basedOnVersion}`}
      </p>
      {library.published ? (
        <div className="mb-10 border-l-2 border-pinnacle-violet pl-3 text-sm">
          <p>Published libraries never change. To change wording, make a draft from this one on the Assessment content page.</p>
          {!library.inUse && (
            <form action={useForReports} className="mt-3">
              <input type="hidden" name="libraryId" value={library.id} />
              <button type="submit" className="rounded border border-pinnacle-light/60 px-4 py-2 text-sm">
                Use this library for reports
              </button>
            </form>
          )}
        </div>
      ) : (
        <p className="mb-10 border-l-2 border-pinnacle-violet pl-3 text-sm">
          Changes save one narrative at a time and are not used in any report until you publish this draft (at the foot of
          the page). Each narrative is one paragraph, written for the score range named above it.
        </p>
      )}
      <Narratives library={library} />
      {!library.published && (
        <>
          <section className="mb-12">
            <h2 className={heading}>Publish</h2>
            <p className="mb-4 text-sm text-pinnacle-gray-blue">
              Publishing locks this version for good and uses it for every report not yet released, including reports the
              team is reviewing now. Reports already released to clients keep their wording.
            </p>
            <ResultForm action={publishAndUse} submit={`Publish ${library.version} and use it for reports`}>
              <input type="hidden" name="libraryId" value={library.id} />
            </ResultForm>
          </section>
          <section>
            <h2 className={heading}>Delete this draft</h2>
            <form action={discardLibraryDraft}>
              <input type="hidden" name="libraryId" value={library.id} />
              <button type="submit" className="rounded border border-pinnacle-light/60 px-4 py-2 text-sm">
                Delete draft {library.version}
              </button>
            </form>
          </section>
        </>
      )}
    </>
  );
}

async function LibraryPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin();
  const { id } = await params;
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <Library id={id} />
    </Frame>
  );
}

export default function Page({ params }: PageProps<"/team/content/narratives/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <LibraryPage params={params} />
    </Suspense>
  );
}
