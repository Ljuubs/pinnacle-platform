// Admins only: one question set. A draft can be edited (wording, domain,
// reverse scoring, order; add and remove questions); a locked set is shown
// as it was sent.

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LIMITS } from "@/lib/content/builder.ts";
import { getQuestionSet, NotFoundError, type QuestionSetDetail } from "@/lib/server/builders.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { longDate } from "../../../../format.ts";
import { Frame, Loading } from "../../../../frame.tsx";
import { field, ResultForm } from "../../../forms.tsx";
import { teamLinks } from "../../../nav.ts";
import { discardQuestionSetDraft, dropQuestion, makeQuestionSetLive, newQuestion, saveQuestion, shiftQuestion } from "../../actions.ts";

export const metadata = { title: "Question set · Pinnacle" };

const heading = "mb-4 border-b border-ink/15 pb-3 heading-2";
const quiet = "text-sm text-muted link disabled:no-underline disabled:opacity-40";

function DomainSelect({ set, value, name = "domainId" }: { set: QuestionSetDetail; value?: string; name?: string }) {
  return (
    <select name={name} className={field} defaultValue={value}>
      {set.sections.map((s) => (
        <optgroup key={s.id} label={s.name}>
          {s.domains.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function Draft({ set }: { set: QuestionSetDetail }) {
  return (
    <>
      {set.sections.map((s) => (
        <section key={s.id} className="mb-12">
          <h2 className={heading}>{s.name}</h2>
          {s.questions.length === 0 && <p className="text-muted">No questions in this section.</p>}
          <ol className="flex flex-col gap-6">
            {s.questions.map((q) => (
              <li key={q.id} className="border-l border-ink/15 pl-4">
                <ResultForm action={saveQuestion} submit="Save" className="flex flex-col gap-3">
                  <input type="hidden" name="questionId" value={q.id} />
                  <label className="flex flex-col gap-2">
                    <span className="text-xs text-muted">{q.code}</span>
                    <textarea name="text" defaultValue={q.text} rows={2} maxLength={LIMITS.question} required className={field} />
                  </label>
                  <div className="flex flex-wrap items-center gap-4">
                    <DomainSelect set={set} value={q.domainId} />
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="reverseScored" defaultChecked={q.reverseScored} />
                      Reverse scored
                    </label>
                  </div>
                </ResultForm>
                <div className="mt-2 flex flex-wrap gap-4">
                  <form action={shiftQuestion}>
                    <input type="hidden" name="questionId" value={q.id} />
                    <input type="hidden" name="direction" value="up" />
                    <button type="submit" className={quiet} disabled={q.first}>
                      Move up
                    </button>
                  </form>
                  <form action={shiftQuestion}>
                    <input type="hidden" name="questionId" value={q.id} />
                    <input type="hidden" name="direction" value="down" />
                    <button type="submit" className={quiet} disabled={q.last}>
                      Move down
                    </button>
                  </form>
                  <form action={dropQuestion}>
                    <input type="hidden" name="questionId" value={q.id} />
                    <button type="submit" className={quiet}>
                      Remove
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}

      <section className="mb-12">
        <h2 className={heading}>Add a question</h2>
        <ResultForm action={newQuestion} submit="Add">
          <input type="hidden" name="setId" value={set.id} />
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Domain (the question goes at the end of its questions)</span>
            <DomainSelect set={set} />
          </label>
          <label className="flex flex-col gap-2">
            <span className="text-sm text-muted">Wording</span>
            <textarea name="text" rows={2} maxLength={LIMITS.question} required className={field} />
          </label>
        </ResultForm>
      </section>

      <section className="mb-14">
        <h2 className={heading}>Make version {set.version} live</h2>
        <p className="mb-4 text-sm text-muted">
          Once live, this version can be chosen when setting up a cohort&rsquo;s pre-program campaign, and its questions
          can never be edited again, so every answer always matches the question asked.
        </p>
        <ResultForm action={makeQuestionSetLive} submit={`Make version ${set.version} live`}>
          <input type="hidden" name="setId" value={set.id} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required /> I understand version {set.version} can never be edited again
          </label>
        </ResultForm>
      </section>

      <section>
        <h2 className={heading}>Delete this draft</h2>
        <p className="mb-4 text-sm text-muted">Removes the draft and its questions. Locked versions are never affected.</p>
        <form action={discardQuestionSetDraft}>
          <input type="hidden" name="setId" value={set.id} />
          <button type="submit" className="button-quiet">
            Delete draft version {set.version}
          </button>
        </form>
      </section>
    </>
  );
}

function Locked({ set }: { set: QuestionSetDetail }) {
  const nameOf = new Map(set.sections.flatMap((s) => s.domains.map((d) => [d.id, d.name])));
  return (
    <>
      {set.sections.map((s) => (
        <section key={s.id} className="mb-12">
          <h2 className={heading}>{s.name}</h2>
          <table className="table">
            <tbody>
              {s.questions.map((q) => (
                <tr key={q.id} className="border-t border-ink/10 align-top">
                  <td className="py-2 pr-3 text-muted">{q.code}</td>
                  <td className="py-2 pr-3">{q.text}</td>
                  <td className="py-2 pr-3 text-muted">{nameOf.get(q.domainId)}</td>
                  <td className="py-2 text-muted">{q.reverseScored ? "Reverse scored" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}

async function QuestionSet({ id }: { id: string }) {
  const set = await getQuestionSet(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/team/content" className="link">
          Assessment content
        </Link>
      </p>
      <p className="eyebrow mb-4">Assessment content</p>
      <h1 className="mb-2 heading-1">
        {set.name}, version {set.version}
      </h1>
      <p className="mb-6 text-sm text-muted">
        {set.locked ? `Live since ${longDate(set.lockedAt!.slice(0, 10))}` : "Draft"} · {set.total} questions
        {set.basedOnVersion !== null && ` · copied from version ${set.basedOnVersion}`}
      </p>
      {set.locked ? (
        <p className="mb-10 notice text-sm">
          This version is live, so it can never change. To change questions, make a draft from it on the Assessment
          content page.
        </p>
      ) : (
        <div className="mb-10 notice text-sm">
          <p>
            Changes save one question at a time. Clients see the questions section by section, in the order shown here.
            When the draft is ready, make it live at the foot of this page. Only live versions can be sent to clients.
          </p>
          {set.emptyDomains.length > 0 && (
            <p className="mt-2" role="alert">
              Not ready yet: these domains have no questions, so they could not be scored: {set.emptyDomains.join(", ")}.
            </p>
          )}
        </div>
      )}
      {set.locked ? <Locked set={set} /> : <Draft set={set} />}
    </>
  );
}

async function QuestionSetPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdmin();
  const { id } = await params;
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <QuestionSet id={id} />
    </Frame>
  );
}

export default function Page({ params }: PageProps<"/team/content/questions/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <QuestionSetPage params={params} />
    </Suspense>
  );
}
