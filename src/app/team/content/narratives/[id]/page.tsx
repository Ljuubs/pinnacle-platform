// Admins only: one narrative library, 17 domains × 5 score ranges, read one
// domain at a time: the domains listed by section beside it, each score
// range one line with the start of its narrative, opening to the whole
// narrative and its edit box (?domain= and ?range= open a given one). Any
// narrative can be changed at any time (Mike, 3 Dec 2026); a draft is
// published to put it into use.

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

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";
const RANGES = [1, 2, 3, 4, 5] as const;

type Library = LibraryDetail & { narratives: (domainId: string, range: number) => string };

/** The first sentence, or the first words, of a narrative: enough to recognise it. */
function preview(body: string): string {
  const text = body.trim();
  if (!text) return "Not written yet.";
  const sentence = text.match(/^.{20,180}?[.!?](\s|$)/)?.[0]?.trim();
  if (sentence) return sentence;
  return text.length > 160 ? `${text.slice(0, 160).replace(/\s+\S*$/, "")}…` : text;
}

const domainLink = (libraryId: string, domainId: string) => `/team/content/narratives/${libraryId}?domain=${domainId}`;

function DomainList({ library, current }: { library: Library; current: string }) {
  return (
    <nav aria-label="Domains" className="flex flex-col gap-5 text-sm">
      {library.sections.map((s) => (
        <div key={s.id}>
          <p className="eyebrow mb-2">{s.name}</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 lg:flex-col lg:gap-0">
            {s.domains.map((d) => {
              const written = RANGES.filter((r) => library.narratives(d.id, r).trim()).length;
              const active = d.id === current;
              return (
                <li key={d.id}>
                  <Link
                    href={domainLink(library.id, d.id)}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-baseline justify-between gap-3 py-1 lg:border-l-2 lg:pl-3 ${
                      active
                        ? "font-bold text-ink lg:border-pinnacle-violet"
                        : "text-muted hover:text-ink lg:border-transparent"
                    }`}
                  >
                    <span>{d.name}</span>
                    {written < RANGES.length && <span className="text-xs text-muted">{written}/5</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Narratives({
  library,
  domainId,
  open,
}: {
  library: Library;
  domainId: string | undefined;
  open: number | null;
}) {
  const domains = library.sections.flatMap((s) => s.domains.map((d) => ({ ...d, section: s.name })));
  const index = Math.max(
    0,
    domains.findIndex((d) => d.id === domainId),
  );
  const d = domains[index];
  if (!d) return <p className="text-sm text-muted">This library has no domains.</p>;
  const previous = domains[index - 1];
  const next = domains[index + 1];
  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="lg:sticky lg:top-8 lg:self-start">
        <DomainList library={library} current={d.id} />
      </div>
      <article className="min-w-0">
        <p className="eyebrow mb-2">
          {d.section} · domain {index + 1} of {domains.length}
        </p>
        <h2 className="mb-2 heading-2">{d.name}</h2>
        <p className="mb-6 text-sm text-muted">
          One narrative for each score range. Open a range to read or change it.
        </p>
        <ul className="border-t border-ink/15">
          {RANGES.map((r) => {
            const body = library.narratives(d.id, r);
            return (
              <li key={r} className="border-b border-ink/15">
                <details className="group" open={open === r}>
                  <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 px-2 py-3 hover:bg-ink/[0.03] sm:grid-cols-[9rem_minmax(0,1fr)] [&::-webkit-details-marker]:hidden">
                    <span className="text-sm font-bold whitespace-nowrap">
                      <span
                        aria-hidden
                        className="mr-2 inline-block font-normal text-muted transition-transform group-open:rotate-90"
                      >
                        ›
                      </span>
                      {rangeLabel(r)}
                    </span>
                    <span className="col-span-2 truncate text-sm text-muted group-open:invisible sm:col-span-1">
                      {preview(body)}
                    </span>
                  </summary>
                  <div className="px-2 pb-6 sm:pl-[calc(9rem+1.5rem)]">
                    <ResultForm action={saveNarrative} submit="Save" className="flex flex-col gap-2">
                      <input type="hidden" name="libraryId" value={library.id} />
                      <input type="hidden" name="domainId" value={d.id} />
                      <input type="hidden" name="range" value={r} />
                      <label className="flex flex-col gap-2">
                        <span className="sr-only">
                          {d.name}, score {rangeLabel(r).toLowerCase()}
                        </span>
                        <textarea
                          name="body"
                          defaultValue={body}
                          rows={12}
                          maxLength={LIMITS.narrative}
                          required
                          className={`${field} text-sm leading-relaxed`}
                        />
                      </label>
                    </ResultForm>
                    {library.changes[`${d.id}:${r}`] && (
                      <p className="mt-2 text-xs text-muted">
                        Last changed {longDate(library.changes[`${d.id}:${r}`].at.slice(0, 10))}
                        {library.changes[`${d.id}:${r}`].by ? ` by ${library.changes[`${d.id}:${r}`].by}` : ""}.
                      </p>
                    )}
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
        <div className="mt-8 flex flex-wrap justify-between gap-4 text-sm">
          {previous ? (
            <Link href={domainLink(library.id, previous.id)} className="link">
              ← {previous.name}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={domainLink(library.id, next.id)} className="link">
              {next.name} →
            </Link>
          )}
        </div>
      </article>
    </div>
  );
}

async function Library({ id, domain, range }: { id: string; domain?: string; range?: string }) {
  const detail = await getLibrary(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const byDomain = new Map(detail.sections.flatMap((s) => Object.entries(s.narratives)));
  const library: Library = {
    ...detail,
    narratives: (domain: string, range: number) => byDomain.get(domain)?.[range - 1] ?? "",
  };
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/team/content" className="link">
          Assessment content
        </Link>
      </p>
      <p className="eyebrow mb-4">Assessment content</p>
      <h1 className="mb-2 heading-1">
        {library.name} {library.version}
      </h1>
      <p className="mb-6 text-sm text-muted">
        {library.inUse
          ? "In use for reports"
          : library.published
            ? `Published ${longDate(library.publishedAt!.slice(0, 10))}`
            : "Draft"}
        {library.basedOnVersion !== null && ` · copied from ${library.basedOnVersion}`}
      </p>
      <div className="mb-10 notice text-sm">
        <p>
          Every narrative can be changed at any time; each one saves on its own.{" "}
          {library.inUse
            ? "This library is in use, so a change applies straight away to every report not yet released."
            : library.published
              ? "This library is not in use, so changes reach reports only once it is chosen for them."
              : "This is a draft: changes reach reports only once it is published (at the foot of the page)."}{" "}
          Released reports are frozen copies and never change. Each change is recorded with the wording it replaced.
        </p>
        {library.published && !library.inUse && (
          <form action={useForReports} className="mt-3">
            <input type="hidden" name="libraryId" value={library.id} />
            <button type="submit" className="button-quiet">
              Use this library for reports
            </button>
          </form>
        )}
      </div>
      <Narratives library={library} domainId={domain} open={RANGES.find((r) => String(r) === range) ?? null} />
      {!library.published && (
        <>
          <section className="mb-12">
            <h2 className={heading}>Publish</h2>
            <p className="mb-4 text-sm text-muted">
              Publishing locks this version for good and uses it for every report not yet released, including reports
              the team is reviewing now. Reports already released to clients keep their wording.
            </p>
            <ResultForm action={publishAndUse} submit={`Publish ${library.version} and use it for reports`}>
              <input type="hidden" name="libraryId" value={library.id} />
            </ResultForm>
          </section>
          <section>
            <h2 className={heading}>Delete this draft</h2>
            <form action={discardLibraryDraft}>
              <input type="hidden" name="libraryId" value={library.id} />
              <button type="submit" className="button-quiet">
                Delete draft {library.version}
              </button>
            </form>
          </section>
        </>
      )}
    </>
  );
}

type Search = { domain?: string; range?: string };

async function LibraryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  const { domain, range } = await searchParams;
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <Library id={id} domain={domain} range={range} />
    </Frame>
  );
}

export default function Page({ params, searchParams }: PageProps<"/team/content/narratives/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <LibraryPage params={params} searchParams={searchParams as Promise<Search>} />
    </Suspense>
  );
}
