// Messages: every conversation the signed-in team member can read (Mike,
// 8 Dec 2026). Conversations about a client are open to the client's coaches
// and every Admin; a private conversation, to its two people only. Admins
// see theirs here too, so the team's exchanges add to everyone's profile.

import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { listClients } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";
import { directConversationWith, listConversations, openConversation, teamDirectory } from "@/lib/server/team.ts";

import { Frame, Loading } from "../../frame.tsx";
import { postMessage } from "../dashboard/actions.ts";
import { MessageForm, MessageList } from "../dashboard/conversation.tsx";
import { ConversationRow, Icon, TITLE_NAME } from "../dashboard/ui.tsx";
import { ResultForm } from "../forms.tsx";
import { teamLinks } from "../nav.ts";

export const metadata = { title: "Messages · Pinnacle" };

type Search = Promise<{
  c?: string | string[];
  to?: string | string[];
  new?: string | string[];
  about?: string | string[];
}>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

// Two plain choices first (audit, 9 Dec 2026): a conversation about a client,
// which the team reads and the client never sees, or a private one with one
// team member. Each choice then lists only its own people.
async function NewMessage({ to, about }: { to?: string; about?: string }) {
  const session = await requireTeam();
  const [team, clients] = await Promise.all([teamDirectory(), listClients()]);
  const people = team.filter((p) => p.userId !== session.userId);
  const kind = to || about === "person" ? "person" : "client";
  const chosen = to && people.some((p) => p.userId === to) ? `user:${to}` : "";
  const choice = (value: "client" | "person", title: string, who: string[]) => {
    const on = kind === value;
    return (
      <Link
        href={`/team/messages?new=1&about=${value}`}
        aria-current={on ? "true" : undefined}
        className={`flex min-w-0 flex-1 basis-0 flex-col gap-2 border px-5 py-4 transition-colors ${on ? "border-ink bg-ink/[0.03]" : "border-ink/15 hover:border-ink/40"}`}
      >
        <span className="flex items-center gap-2.5 font-bold">
          <span className={`marker !h-2.5 !w-2.5 ${on ? "marker-filled" : ""}`} aria-hidden />
          {title}
        </span>
        <span className="flex flex-wrap gap-1.5">
          {who.map((w) => (
            <span key={w} className="status-label status-not-sent">
              {w}
            </span>
          ))}
        </span>
      </Link>
    );
  };
  return (
    <section className="client-panel bg-panel">
      <div className="border-b border-ink/10 px-6 py-5 sm:px-7">
        <h2 className="heading-3">New message</h2>
      </div>
      <div className="flex flex-col gap-6 p-6 sm:p-7">
        <nav aria-label="Who the message is for" className="flex flex-col gap-3 sm:flex-row">
          {choice("client", "About a client", ["Read by their coaches and the Admins", "Never shown to the client"])}
          {choice("person", "To a team member", ["Read by the two of you only"])}
        </nav>
        <ResultForm action={postMessage} submit="Send">
          <input type="hidden" name="back" value="/team/messages" />
          <label className="flex flex-col gap-2">
            <span className="eyebrow">{kind === "client" ? "Client" : "Team member"}</span>
            {kind === "client" ? (
              <select name="to" required defaultValue="" className="field">
                <option value="" disabled>
                  {clients.length ? "Choose a client…" : "No clients yet"}
                </option>
                {clients.map((c) => (
                  <option key={c.id} value={`client:${c.id}`}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <select name="to" required defaultValue={chosen} className="field">
                <option value="" disabled>
                  Choose a team member…
                </option>
                {people.map((p) => (
                  <option key={p.userId} value={`user:${p.userId}`}>
                    {p.name}, {TITLE_NAME[p.title]}
                  </option>
                ))}
              </select>
            )}
          </label>
          <label className="flex flex-col gap-2">
            <span className="eyebrow">Message</span>
            <textarea name="body" required rows={5} maxLength={5000} className="field w-full resize-y" />
          </label>
        </ResultForm>
      </div>
    </section>
  );
}

async function OpenConversation({ opened }: { opened: Awaited<ReturnType<typeof openConversation>> }) {
  const session = await requireTeam();
  const { summary, messages } = opened;
  const title = summary.other ? summary.other.name : (summary.clientName ?? "A client");
  const clientLink = summary.clientId
    ? `/team/go/client/${summary.clientId}`
    : null;
  return (
    <section className="client-panel flex flex-col bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 px-6 py-5 sm:px-7">
        <div className="min-w-0">
          <h2 className="heading-3">{title}</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {summary.other ? (
              <>
                <span className="status-label status-not-sent">{TITLE_NAME[summary.other.title]}</span>
                <span className="status-label status-sent">Only the two of you</span>
              </>
            ) : (
              <span className="status-label status-sent">Read by the client’s coaches and the Admins</span>
            )}
          </div>
        </div>
        {clientLink && (
          <Link href={clientLink} className="button-quiet gap-2">
            Open client
            <Icon name="arrow" />
          </Link>
        )}
      </div>
      <MessageList messages={messages} viewerId={session.userId} empty="No messages yet." />
      <MessageForm
        action={postMessage}
        fields={{ to: summary.other ? `user:${summary.other.userId}` : `client:${summary.clientId}`, back: "/team/messages" }}
        placeholder={summary.other ? `Write to ${summary.other.name}` : `Write to the team about ${summary.clientName}`}
      />
    </section>
  );
}

async function Messages({ searchParams }: { searchParams: Search }) {
  const session = await requireTeam();
  const params = await searchParams;
  const to = one(params.to);
  if (to) {
    const existing = await directConversationWith(session, to);
    if (existing) redirect(`/team/messages?c=${existing}`);
  }
  const open = one(params.c);
  const composing = !open || to !== undefined || one(params.new) !== undefined;
  // Open (and so mark read) first, so the list below no longer shows it unread.
  const opened = composing ? null : await openConversation(open!);
  const conversations = await listConversations(session);
  const unread = conversations.filter((c) => c.unread).length;

  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(session.role === "admin")} full>
      <header className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Team</p>
          <h1 className="heading-1 flex items-center gap-4">
            Messages
            {unread > 0 && <span className="status-label status-sent !font-sans">{unread} unread</span>}
          </h1>
        </div>
        {!composing && (
          <Link href="/team/messages?new=1" className="button gap-2">
            <Icon name="plus" />
            New message
          </Link>
        )}
      </header>
      <div className="grid gap-8 xl:grid-cols-[27rem_minmax(0,1fr)] xl:gap-10">
        <section className="client-panel self-start bg-panel">
          {conversations.length === 0 ? (
            <p className="px-6 py-8 sm:px-7">No conversations yet.</p>
          ) : (
            <ul>
              {conversations.map((c) => (
                <ConversationRow
                  key={c.id}
                  c={c}
                  viewerId={session.userId}
                  showUnread
                  active={c.id === open}
                  href={`/team/messages?c=${c.id}`}
                />
              ))}
            </ul>
          )}
        </section>
        <div className="order-first min-w-0 xl:order-none">
          {opened ? <OpenConversation opened={opened} /> : <NewMessage to={to} about={one(params.about)} />}
        </div>
      </div>
    </Frame>
  );
}

export default function MessagesPage({ searchParams }: PageProps<"/team/messages">) {
  return (
    <Suspense fallback={<Loading />}>
      <Messages searchParams={searchParams} />
    </Suspense>
  );
}
