// Admins only: the wording of one email, to read and change.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { recipientsOf, WORDING_KINDS, WORDING_NAME, type WordingKind } from "@/lib/email/templates.ts";
import { readEmailSettings } from "@/lib/email/settings.ts";
import { requireAdmin } from "@/lib/server/session.ts";
import { loadWording } from "@/lib/server/wording.ts";

import { longDate } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { restoreEmailWording } from "../../actions.ts";
import { ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { WordingEditor } from "./wording-editor.tsx";

export const metadata = { title: "Email wording · Pinnacle" };

const isKind = (k: string): k is WordingKind => (WORDING_KINDS as string[]).includes(k);

async function Editor({ kind, done }: { kind: WordingKind; done?: string }) {
  const all = await loadWording();
  const { edited, ...wording } = all[kind];
  const { siteUrl } = readEmailSettings(process.env);
  return (
    <>
      <p className="mb-8 text-sm text-muted">
        To: {recipientsOf(kind)}.
        <br />
        {edited
          ? `Wording changed ${longDate(edited.at)}${edited.by ? ` by ${edited.by}` : ""}.`
          : "The original wording."}
      </p>
      {done === "restored" && (
        <p role="status" className="mb-8 notice text-sm">
          The original wording is back in use.
        </p>
      )}
      <WordingEditor kind={kind} initial={wording} siteUrl={siteUrl} />
      {edited && (
        <section className="mt-16 border-t border-ink/15 pt-8">
          <h2 className="mb-2 heading-3">Restore the original wording</h2>
          <p className="mb-4 text-sm text-muted">
            Replaces the changed wording above with the wording the platform started with.
          </p>
          <ResultForm action={restoreEmailWording} submit="Restore the original wording">
            <input type="hidden" name="kind" value={kind} />
          </ResultForm>
        </section>
      )}
    </>
  );
}

async function EditorFrame({
  params,
  searchParams,
}: {
  params: Promise<{ kind: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const session = await requireAdmin();
  const { kind } = await params;
  const { done } = await searchParams;
  if (!isKind(kind)) notFound();
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <p className="mb-4 text-sm">
        <Link href="/team/emails" className="text-muted link">
          Emails
        </Link>
      </p>
      <p className="eyebrow mb-4">Email wording</p>
      <h1 className="mb-4 heading-1">{WORDING_NAME[kind]}</h1>
      <Editor kind={kind} done={done} />
    </Frame>
  );
}

export default function Page({ params, searchParams }: PageProps<"/team/emails/[kind]">) {
  return (
    <Suspense fallback={<Loading />}>
      <EditorFrame params={params} searchParams={searchParams as Promise<{ done?: string }>} />
    </Suspense>
  );
}
