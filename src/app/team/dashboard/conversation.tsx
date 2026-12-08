// A conversation's messages, oldest first, with the box to write the next
// one. Used on a client's view (the team's conversation about the client)
// and on the Messages page.

import type { Message, TeamRole } from "@/lib/server/team.ts";

import type { FormResult } from "../actions.ts";
import { ResultForm } from "../forms.tsx";
import { initials } from "./ui.tsx";
import { When } from "./when.tsx";

const ROLE = { admin: "Admin", coach: "Coach / therapist" } as const satisfies Record<TeamRole, string>;

export function MessageList({ messages, viewerId, empty }: { messages: Message[]; viewerId: string; empty: string }) {
  if (messages.length === 0) return <p className="flex-1 p-6 sm:p-7">{empty}</p>;
  return (
    <ol className="flex flex-1 flex-col gap-5 p-6 sm:p-7">
      {messages.map((m) => {
        const mine = m.authorId === viewerId;
        return (
          <li key={m.id} className={`flex gap-3 ${mine ? "flex-row-reverse" : ""}`}>
            <span className="client-avatar client-avatar-small" aria-hidden>
              {initials(m.authorName)}
            </span>
            <div className={`flex min-w-0 flex-col ${mine ? "items-end text-right" : ""}`}>
              <p className="mb-1.5 text-xs text-muted">
                {mine ? "You" : `${m.authorName}, ${ROLE[m.authorRole]}`} · <When iso={m.at} />
              </p>
              <p
                className={`whitespace-pre-line px-4 py-3 text-left text-sm leading-relaxed ${mine ? "bg-pinnacle-black text-pinnacle-light" : "bg-canvas"}`}
              >
                {m.body}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function MessageForm({
  action,
  fields,
  placeholder,
}: {
  action: (previous: FormResult, form: FormData) => Promise<FormResult>;
  fields: Record<string, string>;
  placeholder: string;
}) {
  return (
    <div className="border-t border-ink/10 p-6 sm:p-7">
      <ResultForm action={action} submit="Send" className="flex flex-col gap-3">
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label htmlFor="reply" className="sr-only">
          Write a message
        </label>
        <textarea id="reply" name="body" required rows={2} maxLength={5000} className="field w-full resize-y" placeholder={placeholder} />
      </ResultForm>
    </div>
  );
}
