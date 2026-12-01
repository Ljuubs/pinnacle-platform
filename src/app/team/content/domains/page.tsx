// Admins only: the 17 domains by section. An Admin can rename a domain; the
// sections, the number of domains and which end is healthy are fixed,
// because the report's layout is built around them.

import Link from "next/link";
import { Suspense } from "react";

import { LIMITS } from "@/lib/content/builder.ts";
import { listDomains } from "@/lib/server/builders.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../../frame.tsx";
import { field, ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { saveDomainName } from "../actions.ts";

export const metadata = { title: "Domains · Pinnacle" };

const heading = "mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light";

async function Domains() {
  const sections = await listDomains();
  return (
    <>
      {sections.map((s) => (
        <section key={s.id} className="mb-12">
          <h2 className={heading}>{s.name}</h2>
          <ul className="flex flex-col gap-4">
            {s.domains.map((d) => (
              <li key={d.id}>
                <ResultForm action={saveDomainName} submit="Rename" className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="domainId" value={d.id} />
                  <label className="flex flex-col gap-1">
                    <span className="text-xs text-pinnacle-gray-blue">
                      {d.highScoreIsHealthy ? "A high score is the healthy end" : "A high score is the end to watch"}
                    </span>
                    <input name="name" defaultValue={d.name} maxLength={LIMITS.domainName} required className={`${field} w-72`} />
                  </label>
                </ResultForm>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

async function DomainsFrame() {
  const session = await requireAdmin();
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <p className="mb-2 text-sm">
        <Link href="/team/content" className="underline underline-offset-4">
          Assessment content
        </Link>
      </p>
      <h1 className="mb-6 text-3xl font-light">Domains</h1>
      <div className="mb-10 border-l-2 border-pinnacle-violet pl-3 text-sm">
        <p>
          A new name appears at once on every page and in every report not yet released; released reports keep the name
          they were released with. Keep names close to their current length: the report&rsquo;s charts place each label
          by hand, so a much longer name may not fit. Please check a report after renaming.
        </p>
        <p className="mt-2 text-pinnacle-gray-blue">
          Sections, the number of domains and which end is healthy are fixed, because the report&rsquo;s layout is built
          around them. Domain descriptions are part of the report&rsquo;s fixed text.
        </p>
      </div>
      <Domains />
    </Frame>
  );
}

export default function DomainsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <DomainsFrame />
    </Suspense>
  );
}
