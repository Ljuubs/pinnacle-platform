// One client, seen from a coach's dashboard (mock-up, 8 Dec 2026): what the
// coach needs for this client in one place. Assessments and results, the
// team's notes, and the conversation about the client.

import Link from "next/link";

import { AVERY_MESSAGES, AVERY_NOTES, COACH, type MockClient } from "./data.ts";
import { Icon, initials, PanelSection, StageLabel } from "./ui.tsx";

const STEPS = [
  ["Joined", "6 Oct 2026"],
  ["Pre-program sent", "20 Oct 2026"],
  ["Pre-program submitted", "24 Oct 2026"],
  ["Pre-program report released", "28 Oct 2026"],
  ["Post-program sent", "1 Dec 2026"],
  ["Post-program submitted", "8 Dec 2026"],
  ["Post-program report released", ""],
];

function Journey({ done }: { done: number }) {
  return (
    <ol className="journey" aria-label="Programme progress">
      {STEPS.map(([label, at], i) => {
        const state = i < done ? "done" : i === done ? "next" : "later";
        return (
          <li key={label} className={`journey-step journey-${state}`}>
            <span className="journey-dot" aria-hidden />
            <p className="journey-label">{label}</p>
            <p className="text-xs text-muted">{i < done ? at : state === "next" ? "Next" : " "}</p>
          </li>
        );
      })}
    </ol>
  );
}

function Person({ name, role, you = false }: { name: string; role: string; you?: boolean }) {
  return (
    <li className="flex items-center gap-3">
      <span className="client-avatar client-avatar-small" aria-hidden>
        {initials(name)}
      </span>
      <div className="min-w-0 flex-1">
        <p>{name}</p>
        <div className="mt-1 flex gap-1.5">
          <span className="status-label status-not-sent">{role}</span>
          {you && <span className="status-label status-sent">You</span>}
        </div>
      </div>
      {!you && (
        <a href="#conversation" className="button-quiet !min-h-0 !px-3 !py-1.5 text-sm">
          Message
        </a>
      )}
    </li>
  );
}

/** A compact assessment row: what it is, where it stands, and what to do. */
function AssessmentRow({
  title,
  label,
  facts,
  children,
}: {
  title: string;
  label: React.ReactNode;
  facts: [string, string][];
  children: React.ReactNode;
}) {
  return (
    <article className="client-card flex flex-col bg-panel p-6 sm:p-7">
      <div className="mb-5 flex items-start justify-between gap-4">
        <h3 className="heading-3">{title}</h3>
        {label}
      </div>
      <dl className="grid grid-cols-3 gap-4">
        {facts.map(([l, v]) => (
          <div key={l}>
            <dt className="mb-0.5 text-xs text-muted">{l}</dt>
            <dd className="text-sm whitespace-nowrap">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap gap-3 pt-6">{children}</div>
    </article>
  );
}

export function CoachClientView({ c, viewer }: { c: MockClient; viewer: "coach" | "admin" }) {
  const first = c.name.split(" ")[0];
  const back = viewer === "coach" ? "/mockup/coach" : "/mockup/admin/coach";
  const notes = AVERY_NOTES.map((n) => ({ ...n, text: n.text.replaceAll("Avery", first) }));
  const messages = AVERY_MESSAGES.map((m) => ({ ...m, text: m.text.replaceAll("Avery", first), mine: viewer === "coach" && m.mine }));

  return (
    <>
      <Link href={back} className="tag tag-link mb-8">
        <span className="rotate-180">
          <Icon name="arrow" />
        </span>
        {viewer === "coach" ? "Dashboard" : `${COACH.name}’s dashboard`}
      </Link>

      <header className="mb-8 flex flex-col gap-6 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-5 sm:gap-7">
          <div className="client-avatar" aria-hidden>
            {initials(c.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow mb-2">Client</p>
            <h1 className="heading-1">{c.name}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="tag">{c.cohort}</span>
              <span className="tag">With {viewer === "coach" ? "you" : COACH.name.split(" ")[0]} since October 2026</span>
              <StageLabel stage={c.stage} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="button-quiet gap-2">
            <Icon name="mail" />
            Email {first}
          </button>
          <button type="button" className="button-quiet gap-2">
            Client page
            <Icon name="arrow" />
          </button>
        </div>
      </header>

      <Journey done={c.stepsDone} />

      <div className="grid gap-8 xl:grid-cols-[25rem_minmax(0,1fr)] xl:gap-10 2xl:grid-cols-[27rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8 xl:gap-10">
        <aside className="client-panel bg-panel">
          <PanelSection title="Contact">
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="contact-icon">
                  <Icon name="mail" />
                </span>
                <span className="break-all">{c.slug === "avery" ? "avery.fairbrook" : c.slug}@example.com</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="contact-icon">
                  <Icon name="phone" />
                </span>
                <span>+44 20 7946 0999</span>
              </div>
            </div>
          </PanelSection>
          <PanelSection title="Working with this client">
            <ul className="flex flex-col gap-4">
              <Person name={COACH.name} role="Coach" you={viewer === "coach"} />
              <Person name="Sasha Quinn" role="Therapist" />
              <Person name="Sharon Toye" role="Admin" />
            </ul>
          </PanelSection>
        </aside>
          <section id="conversation" className="client-panel flex flex-1 flex-col bg-panel">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 px-6 py-5 sm:px-7">
              <h2 className="heading-3">Conversation</h2>
              <span className="tag">{messages.length} messages</span>
            </div>
            <ol className="flex flex-1 flex-col gap-5 p-6 sm:p-7">
              {messages.map((m, i) => (
                <li key={i} className={`flex gap-3 ${m.mine ? "flex-row-reverse" : ""}`}>
                  <span className="client-avatar client-avatar-small" aria-hidden>
                    {initials(m.from)}
                  </span>
                  <div className={`flex min-w-0 flex-col ${m.mine ? "items-end text-right" : ""}`}>
                    <p className="mb-1.5 text-xs text-muted">
                      {m.mine ? "You" : `${m.from}, ${m.role}`} · {m.when}
                    </p>
                    <p className={`px-4 py-3 text-left text-sm leading-relaxed ${m.mine ? "bg-pinnacle-black text-pinnacle-light" : "bg-canvas"}`}>
                      {m.text}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <form className="flex flex-col gap-3 border-t border-ink/10 p-6 sm:p-7">
              <label htmlFor="reply" className="sr-only">
                Write a message
              </label>
              <textarea id="reply" rows={2} className="field w-full resize-y" placeholder={`Write to the team about ${first}`} />
              <div className="flex justify-end">
                <button type="button" className="button gap-2">
                  <Icon name="send" />
                  Send
                </button>
              </div>
            </form>
          </section>
        </div>

        <div className="order-first flex min-w-0 flex-col gap-10 xl:order-none">
          <section>
            <h2 className="heading-2 mb-6">Assessments</h2>
            <div className="grid gap-5 2xl:grid-cols-2">
              <AssessmentRow
                title="Post-program"
                label={<span className="status-label status-completed">Submitted</span>}
                facts={[
                  ["Sent", "1 Dec 2026"],
                  ["Submitted", "8 Dec 2026"],
                  ["Report", "Not released"],
                ]}
              >
                <button type="button" className="button gap-2">
                  Release the report
                </button>
                <button type="button" className="button-quiet gap-2 !py-[0.6875rem]">
                  Open report
                  <Icon name="external" />
                </button>
              </AssessmentRow>
              <AssessmentRow
                title="Pre-program"
                label={<span className="status-label status-not-sent">Report released</span>}
                facts={[
                  ["Sent", "20 Oct 2026"],
                  ["Submitted", "24 Oct 2026"],
                  ["Released", "28 Oct 2026"],
                ]}
              >
                <button type="button" className="button-quiet gap-2">
                  Open report
                  <Icon name="external" />
                </button>
              </AssessmentRow>
            </div>
          </section>
          <section>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <h2 className="heading-2">Notes</h2>
              <span className="tag">{notes.length} notes</span>
            </div>
            {viewer === "coach" && (
              <form className="client-panel mb-5 bg-panel p-6 sm:p-7">
                <label htmlFor="note" className="eyebrow mb-3 block">
                  New note
                </label>
                <textarea id="note" rows={3} className="field w-full resize-y" placeholder={`Write a note about ${first}`} />
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    <span className="status-label status-sent">Seen by Admins</span>
                    <span className="status-label status-sent">Seen by Sasha Quinn</span>
                  </div>
                  <button type="button" className="button">
                    Save note
                  </button>
                </div>
              </form>
            )}
            <ol className="flex flex-col gap-5">
              {notes.map((n, i) => (
                <li key={i} className="client-panel bg-panel p-6 sm:p-7">
                  <div className="mb-4 flex flex-wrap items-center gap-3">
                    <span className="client-avatar client-avatar-small" aria-hidden>
                      {initials(n.author)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p>{viewer === "coach" && n.author === COACH.name ? "You" : n.author}</p>
                      <p className="text-xs text-muted">{n.when}</p>
                    </div>
                    <span className="status-label status-not-sent">{n.role}</span>
                  </div>
                  <p className="max-w-[70ch] leading-relaxed">{n.text}</p>
                </li>
              ))}
            </ol>
          </section>

        </div>
      </div>
    </>
  );
}
