// Admins only: one login, and the changes an Admin can make to it.
// The database checks every change again (Admins only, never your own login,
// client logins stay client logins); see the team management migration.

import Link from "next/link";

import { LocalTime } from "../../../local-time.tsx";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { accessName, getAccount, type Account, type LoginEmailRecord } from "@/lib/server/accounts.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { Frame, Loading } from "../../../frame.tsx";
import {
  changeAccessLevel,
  changeClientEmail,
  deleteLoginForGood,
  emailLoginLink,
  giveBackAccess,
  resetLostTwoFactor,
} from "../../actions.ts";
import { field, ResultForm } from "../../forms.tsx";
import { RemoveAccessForm } from "../../undoable.tsx";
import { teamLinks } from "../../nav.ts";

export const metadata = { title: "Login · Pinnacle" };

const when = (iso: string) => <LocalTime iso={iso} />;

const EMAIL_KIND = {
  login_invitation: "Invitation",
  password_reset: "Password reset",
} as const;
const EMAIL_STATUS = {
  requested: "Not finished",
  sent: "Sent",
  held: "Held",
  failed: "Failed",
  not_sent: "Not sent",
} as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-12">
      <h2 className="mb-4 border-b border-ink/15 pb-3 heading-2">{title}</h2>
      {children}
    </section>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="mb-4 text-sm text-muted">{children}</p>;

function Facts({ a }: { a: Account }) {
  const rows: [string, React.ReactNode][] = [
    ["Email address", a.email],
    ["Access level", accessName(a)],
    [
      "Status",
      a.state === "removed"
        ? a.removedAt ? <>Access removed {when(a.removedAt)}</> : "Access removed"
        : a.state === "invited"
          ? "Invited; has not chosen a password yet"
          : "Active",
    ],
    [
      "Two-factor login",
      a.twoFactor
        ? "On"
        : a.role === "client"
          ? "Off (offered, not required)"
          : "Not set up yet (asked for at their next sign-in)",
    ],
    ["Last signed in", a.lastSignInAt ? when(a.lastSignInAt) : "Never"],
  ];
  return (
    <dl className="mb-12 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="break-all">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Emails({ emails }: { emails: LoginEmailRecord[] }) {
  if (emails.length === 0) return <Note>No invitation or password-reset email yet.</Note>;
  return (
    <table className="table">
      <thead className="text-muted">
        <tr>
          <th className="py-2 pr-3 font-normal">When</th>
          <th className="py-2 pr-3 font-normal">Email</th>
          <th className="py-2 font-normal">What happened</th>
        </tr>
      </thead>
      <tbody>
        {emails.map((e) => (
          <tr key={e.createdAt + e.kind} className="border-t border-ink/10 align-top">
            <td className="py-2 pr-3 whitespace-nowrap">{when(e.createdAt)}</td>
            <td className="py-2 pr-3">
              {EMAIL_KIND[e.kind]}
              {e.bySelf ? " (asked for on the sign-in page)" : ""}
            </td>
            <td className="py-2">
              {EMAIL_STATUS[e.status]}
              {e.note ? <span className="block text-muted">{e.note}</span> : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Hidden = ({ id }: { id: string }) => <input type="hidden" name="userId" value={id} />;

function Changes({ a }: { a: Account }) {
  if (a.state === "removed") {
    return (
      <>
        <Section title="Give access back">
          <Note>
            They will be able to sign in again, at the same access level ({accessName(a)}). A coach or therapist starts
            again with no clients assigned.
          </Note>
          <ResultForm action={giveBackAccess} submit="Give access back">
            <Hidden id={a.userId} />
          </ResultForm>
        </Section>
        <Section title="Delete this login">
          <Note>
            For a login made for testing. The login is deleted for good and cannot be given back.{" "}
            {a.role === "client"
              ? "The client’s profile, answers and reports are kept, and the client can be given a new login."
              : "Everything they did on the platform is kept."}{" "}
            The record of emails sent to this address stays on the Emails page.
          </Note>
          <ResultForm action={deleteLoginForGood} submit="Delete this login" look="risky">
            <Hidden id={a.userId} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="confirm" required /> Delete {a.name}
              ’s login for good
            </label>
          </ResultForm>
        </Section>
      </>
    );
  }
  return (
    <>
      {a.role !== "client" && (
        <Section title="Access level">
          <Note>
            An Admin sees and manages everything. A Coach or Therapist sees only the clients assigned to them, with
            their full results, and can release their reports; the two differ only in how they are labelled.
            Moving between Admin and Coach or Therapist ends their client assignments.
          </Note>
          <ResultForm
            action={changeAccessLevel}
            submit="Change access level"
            className="flex flex-wrap items-end gap-4"
          >
            <Hidden id={a.userId} />
            <select name="role" defaultValue={a.role === "admin" ? "admin" : (a.title ?? "coach")} aria-label="Access level" className={field}>
              <option value="admin">Admin</option>
              <option value="coach">Coach</option>
              <option value="therapist">Therapist</option>
            </select>
          </ResultForm>
        </Section>
      )}

      {a.role === "client" && a.clientId && (
        <Section title="Email address">
          <Note>
            The client&rsquo;s one address: they sign in with it and every email goes to it. Changing it here changes
            their client record too.
          </Note>
          <ResultForm action={changeClientEmail} submit="Change email address" className="flex flex-wrap items-end gap-4">
            <Hidden id={a.userId} />
            <input type="hidden" name="clientId" value={a.clientId} />
            <input
              type="email"
              name="email"
              required
              defaultValue={a.email}
              aria-label="Email address"
              className={`${field} min-w-72`}
            />
          </ResultForm>
        </Section>
      )}

      <Section title={a.state === "invited" ? "Invitation" : "Password"}>
        <Note>
          {a.state === "invited"
            ? "Emails the invitation again, with a new link to choose a password. The link works until they have chosen one; any earlier invitation link stops working."
            : "Emails them a link to choose a new password. Their current password keeps working until they do. A team member still needs their authenticator app to finish; if that is lost too, reset two-factor login first."}
        </Note>
        <ResultForm
          action={emailLoginLink}
          submit={a.state === "invited" ? "Send the invitation again" : "Email a password-reset link"}
        >
          <Hidden id={a.userId} />
        </ResultForm>
      </Section>

      <Section title="Lost two-factor login">
        <Note>
          {a.twoFactor
            ? "If they have lost the phone or app that gives their 6-digit codes, this forgets their authenticator and signs them out everywhere. "
            : "They have no authenticator app set up at the moment. "}
          {a.role === "client"
            ? "A client then signs in with their password alone, and may set up two-factor login again."
            : "At their next sign-in they set up their authenticator app again before they can see anything."}{" "}
          Check that the request really comes from them, for example by phone, before you reset it.
        </Note>
        <ResultForm action={resetLostTwoFactor} submit="Reset two-factor login" look="risky">
          <Hidden id={a.userId} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="confirm" required /> I have confirmed it is really them
          </label>
        </ResultForm>
      </Section>

      <Section title="Remove access">
        <Note>
          They are signed out at once and can no longer sign in.{" "}
          {a.role === "client"
            ? "Their client record, assessments and reports are kept."
            : "Everything they did is kept, and their client assignments end."}{" "}
          You can give their access back later.
        </Note>
        <RemoveAccessForm userId={a.userId} name={a.name} />
      </Section>
    </>
  );
}

const DONE = {
  removed: "Access removed. They have been signed out and can no longer sign in.",
  restored: "Access given back, at the same level. A coach or therapist starts again with no clients assigned.",
} as const;

async function Login({ id, done }: { id: string; done?: string }) {
  const found = await getAccount(id);
  if (!found) notFound();
  const { account: a, emails, isSelf } = found;
  const note = done === "removed" || done === "restored" ? DONE[done] : null;
  return (
    <>
      <p className="eyebrow mb-4">User access</p>
      <h1 className="mb-10 heading-1">{a.name}</h1>
      {note && (
        <p role="status" className="mb-8 notice text-sm">
          {note}
        </p>
      )}
      <Facts a={a} />
      {isSelf ? (
        <Note>
          This is your own login. To keep at least one Admin able to make changes, another Admin changes your access
          level, resets or removes your login.
        </Note>
      ) : (
        <Changes a={a} />
      )}
      <Section title="Login emails">
        <Emails emails={emails} />
      </Section>
      {a.role === "client" && a.clientId && (
        <p className="text-sm">
          <Link href={`/team/clients/${a.clientId}`} className="link">
            Open the client hub
          </Link>
        </p>
      )}
    </>
  );
}

async function LoginFrame({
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
        <Link href="/team/accounts" className="text-muted link">
          User access
        </Link>
      </p>
      <Login id={id} done={done} />
    </Frame>
  );
}

export default function LoginPage({ params, searchParams }: PageProps<"/team/accounts/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <LoginFrame params={params} searchParams={searchParams as Promise<{ done?: string }>} />
    </Suspense>
  );
}
