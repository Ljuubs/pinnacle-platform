// Messages: every conversation the signed-in team member can read (Mike,
// 8 Dec 2026). Conversations about a client are open to the client's coaches
// and every Admin; an older private conversation, to its two people only. Admins
// see theirs here too, so the team's exchanges add to everyone's profile.

import Link from "next/link";
import { Suspense } from "react";

import { listClients } from "@/lib/server/campaigns.ts";
import { requireTeam } from "@/lib/server/session.ts";
import { listConversations, openConversation } from "@/lib/server/team.ts";

import { Frame, Loading } from "../../frame.tsx";
import { postMessage } from "../dashboard/actions.ts";
import { MessageForm, MessageList } from "../dashboard/conversation.tsx";
import { ConversationRow, Icon, TITLE_NAME } from "../dashboard/ui.tsx";
import { ResultForm } from "../forms.tsx";
import { teamLinks } from "../nav.ts";

export const metadata = { title: "Messages · Pinnacle" };

type Search = Promise<{
  c?: string | string[];
  new?: string | string[];
}>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

// Every new message is about a client and goes to the team (Mike, 9 Dec
// 2026: no choice between "about a client" and "to a team member"). It is
// read by the client's coaches and therapists and every Admin, never by the
// client. Private conversations started before this stay readable.
async function NewMessage() {
  const clients = await listClients();
  return (
    <section className="client-panel bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 px-6 py-5 sm:px-7">
        <h2 className="heading-3">New message</h2>
        <span className="status-label status-sent">Read by the client’s coaches, therapists and the Admins</span>
      </div>
      <div className="p-6 sm:p-7">
        <ResultForm action={postMessage} submit="Send">
          <input type="hidden" name="back" value="/team/messages" />
          <label className="flex flex-col gap-2">
            <span className="eyebrow">About</span>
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
  const open = one(params.c);
  const composing = !open || one(params.new) !== undefined;
  // Open (and so mark read) first, so the list below no longer shows it unread.
  const opened = composing ? null : await openConversation(open!);
  const conversations = await listConversations(session);
  const unread = conversations.filter((c) => c.unread).length;

  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(session.role === "admin")} full>
      <header className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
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
          {opened ? <OpenConversation opened={opened} /> : <NewMessage />}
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
