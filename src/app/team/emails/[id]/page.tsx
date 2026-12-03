// Admins only: one email in the library, to read, change, send or delete.
// "new" starts a new email.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { readEmailSettings } from "@/lib/email/settings.ts";
import { NEW_TEMPLATE, recipientsOf } from "@/lib/email/templates.ts";
import { libraryEmail, loadLibrary, sendChoices } from "@/lib/server/library.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { longDate } from "../../../format.ts";
import { Frame, Loading } from "../../../frame.tsx";
import { deleteEmail } from "../../actions.ts";
import { ResultForm } from "../../forms.tsx";
import { teamLinks } from "../../nav.ts";
import { EmailEditor } from "./email-editor.tsx";
import { SendForm } from "./send-form.tsx";

export const metadata = { title: "Email · Pinnacle" };

const section = "mt-16 border-t border-ink/15 pt-8";

async function NewEmail() {
  const library = await loadLibrary();
  const { siteUrl } = readEmailSettings(process.env);
  return (
    <>
      <p className="eyebrow mb-4">Email library</p>
      <h1 className="mb-4 heading-1">New email</h1>
      <p className="mb-10 text-sm text-muted">
        Once it is in the library, you can send it to a cohort, or some of its members, from its page.
      </p>
      <EmailEditor
        id="new"
        context="custom"
        initialName=""
        initial={NEW_TEMPLATE}
        siteUrl={siteUrl}
        custom={library.tags}
      />
    </>
  );
}

async function OneEmail({ id, done }: { id: string; done?: string }) {
  const found = await libraryEmail(id);
  if (!found) notFound();
  const { email, library } = found;
  const { siteUrl } = readEmailSettings(process.env);
  const builtIn = email.context !== "custom";
  const choices = builtIn ? null : await sendChoices();
  return (
    <>
      <p className="eyebrow mb-4">{builtIn ? "Sent automatically" : "Email library"}</p>
      <h1 className="mb-4 heading-1">{email.name}</h1>
      <p className="mb-8 text-sm text-muted">
        {builtIn ? (
          <>To: {recipientsOf(email.context)}.</>
        ) : (
          "Sent by hand to the cohort members you choose, at the foot of this page."
        )}
        {email.edited && (
          <>
            <br />
            {builtIn ? "Wording changed" : "Last saved"} {longDate(email.edited.at)}
            {email.edited.by ? ` by ${email.edited.by}` : ""}.
          </>
        )}
      </p>
      {done === "created" && (
        <p role="status" className="mb-8 notice text-sm">
          Added to the library.
        </p>
      )}
      <EmailEditor
        id={email.id}
        context={email.context}
        initialName={email.name}
        initial={email}
        siteUrl={siteUrl}
        custom={library.tags}
      />

      {choices && (
        <section className={section}>
          <h2 className="mb-2 heading-2">Send this email</h2>
          <p className="mb-6 text-sm text-muted">
            Choose a cohort, then who in it receives the email. Only members with a login can be emailed. It goes out
            with the wording last saved above. Invented people only until the security review.
          </p>
          <SendForm id={email.id} cohorts={choices.cohorts} />
        </section>
      )}

      {builtIn ? (
        email.edited && (
          <section className={section}>
            <h2 className="mb-2 heading-3">Restore the original wording</h2>
            <p className="mb-4 text-sm text-muted">
              Replaces the wording above with the wording the platform started with.
            </p>
            <ResultForm action={deleteEmail} submit="Restore the original wording">
              <input type="hidden" name="id" value={email.id} />
            </ResultForm>
          </section>
        )
      ) : (
        <section className={section}>
          <h2 className="mb-2 heading-3">Delete this email</h2>
          <p className="mb-4 text-sm text-muted">
            Removes it from the library. Copies already sent stay in Recorded emails.
          </p>
          <ResultForm action={deleteEmail} submit="Delete this email">
            <input type="hidden" name="id" value={email.id} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" required /> Delete “{email.name}”
            </label>
          </ResultForm>
        </section>
      )}
    </>
  );
}

async function EmailFrame({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const session = await requireAdmin();
  const { id } = await params;
  const { done } = await searchParams;
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <p className="mb-4 text-sm">
        <Link href="/team/emails" className="text-muted link">
          Emails
        </Link>
      </p>
      {id === "new" ? <NewEmail /> : <OneEmail id={id} done={done} />}
    </Frame>
  );
}

export default function Page({ params, searchParams }: PageProps<"/team/emails/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <EmailFrame params={params} searchParams={searchParams as Promise<{ done?: string }>} />
    </Suspense>
  );
}
