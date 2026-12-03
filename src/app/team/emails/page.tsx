// Admins only: the notification emails. Whether sending is set up, who
// receives what, the wording of each email, and every email recorded,
// with what happened to it.

import { Suspense } from "react";

import { EMAIL_KINDS, LOGIN_EMAIL_RECIPIENTS, RECIPIENTS, renderEmail, renderLoginEmail, type EmailKind, type LoginEmailKind } from "@/lib/email/templates.ts";
import { LOGIN_LINK_HOURS } from "@/lib/server/login-emails.ts";
import { listOutbox, type OutboxEmail } from "@/lib/server/email.ts";
import { requireAdmin } from "@/lib/server/session.ts";

import { kindLabel, longDate } from "../../format.ts";
import { Frame, Loading } from "../../frame.tsx";
import { sendWaitingEmails } from "../actions.ts";
import { ResultForm } from "../forms.tsx";
import { teamLinks } from "../nav.ts";

export const metadata = { title: "Emails · Pinnacle" };

const heading = "mb-4 border-b border-pinnacle-gray-blue/40 pb-2 text-2xl font-light";

const NAME: Record<EmailKind, string> = {
  invitation: "Invitation",
  reminder: "Reminder",
  submitted: "Assessment submitted",
  report_ready: "Report ready",
};

const STATUS: Record<OutboxEmail["status"], string> = {
  pending: "Waiting to send",
  sent: "Sent",
  held: "Held (not sent)",
  failed: "Failed",
  expired: "Expired (not sent)",
};

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(iso)) + " UTC";

async function Emails() {
  const { emails, configured, allowed, siteUrl } = await listOutbox();
  const sample = { toName: "Avery Fairbrook", clientName: "Avery Fairbrook", assessmentKind: "pre" as const, dueOn: "2027-01-11" };
  return (
    <>
      <section className="mb-12 border-l-2 border-pinnacle-violet pl-3 text-sm">
        {configured ? (
          <p>
            Sending is on. During the build, emails go only to{" "}
            {allowed.length === 0 ? "nobody (the allowed list is empty)" : allowed.includes("*") ? "everyone" : allowed.join(", ")}; any
            other address is held and not sent.
          </p>
        ) : (
          <p>
            Sending is not set up yet, so no email leaves the platform. Emails are still recorded below; any not sent
            within a day expire rather than go out late.
          </p>
        )}
        <p className="mt-2 text-pinnacle-gray-blue">Emails never contain scores or results, only a link to sign in at {siteUrl}.</p>
      </section>

      <section className="mb-14">
        <h2 className={heading}>Recorded emails</h2>
        {emails.length === 0 ? (
          <p className="text-pinnacle-gray-blue">None yet.</p>
        ) : (
          <table className="mb-6 w-full text-left text-sm">
            <thead className="text-pinnacle-gray-blue">
              <tr>
                <th className="py-2 pr-3 font-normal">When</th>
                <th className="py-2 pr-3 font-normal">Email</th>
                <th className="py-2 pr-3 font-normal">To</th>
                <th className="py-2 font-normal">What happened</th>
              </tr>
            </thead>
            <tbody>
              {emails.map((e) => (
                <tr key={e.id} className="border-t border-pinnacle-gray-blue/20 align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{when(e.createdAt)}</td>
                  <td className="py-2 pr-3">
                    {NAME[e.kind]}
                    <span className="block text-xs text-pinnacle-gray-blue">
                      {e.clientName} · {kindLabel(e.assessmentKind).toLowerCase()}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    {e.toName}
                    <span className="block text-xs break-all text-pinnacle-gray-blue">{e.toEmail}</span>
                  </td>
                  <td className="py-2">
                    {STATUS[e.status]}
                    {e.sentAt && <span className="block text-xs text-pinnacle-gray-blue">{when(e.sentAt)}</span>}
                    {e.note && <span className="block text-xs text-pinnacle-gray-blue">{e.note}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {configured && <ResultForm action={sendWaitingEmails} submit="Send waiting emails now" className="flex flex-col gap-2"><span /></ResultForm>}
      </section>

      <section>
        <h2 className={heading}>Wording</h2>
        <p className="mb-8 text-sm text-pinnacle-gray-blue">
          Draft wording, shown here with a sample client. Names, the assessment and the due date are filled in for each
          email.
        </p>
        <div className="flex flex-col gap-10">
          {EMAIL_KINDS.map((kind) => {
            const email = renderEmail({ kind, ...sample, toName: kind === "submitted" ? "Mike Ljubsa" : sample.toName }, siteUrl);
            return (
              <article key={kind}>
                <h3 className="mb-1 text-lg">{NAME[kind]}</h3>
                <p className="mb-3 text-sm text-pinnacle-gray-blue">To: {RECIPIENTS[kind]}</p>
                <div className="rounded bg-pinnacle-light p-5 text-sm text-pinnacle-black">
                  <p className="mb-3 font-bold">{email.subject}</p>
                  <p className="whitespace-pre-line">{email.text}</p>
                </div>
              </article>
            );
          })}
          {(["login_invitation", "password_reset"] as LoginEmailKind[]).map((kind) => {
            const email = renderLoginEmail({ kind, toName: sample.toName, link: `${siteUrl}/set-password?…`, validForHours: kind === "password_reset" ? LOGIN_LINK_HOURS : null });
            return (
              <article key={kind}>
                <h3 className="mb-1 text-lg">{kind === "login_invitation" ? "Login invitation" : "Password reset"}</h3>
                <p className="mb-3 text-sm text-pinnacle-gray-blue">
                  To: {LOGIN_EMAIL_RECIPIENTS[kind]}. Sent straight away (each login&rsquo;s page records it); no working link is ever stored. {kind === "login_invitation" ? "The invitation link works until they have chosen a password." : "The reset link works once, for one hour."}
                </p>
                <div className="rounded bg-pinnacle-light p-5 text-sm text-pinnacle-black">
                  <p className="mb-3 font-bold">{email.subject}</p>
                  <p className="whitespace-pre-line">{email.text}</p>
                </div>
              </article>
            );
          })}
        </div>
        <p className="mt-8 text-xs text-pinnacle-gray-blue">Due dates are written in full, for example {longDate("2027-01-11")}.</p>
      </section>
    </>
  );
}

async function EmailsFrame() {
  const session = await requireAdmin();
  return (
    <Frame name={session.displayName ?? session.email} role={session.role} links={teamLinks(true)}>
      <h1 className="mb-8 text-3xl font-light">Emails</h1>
      <Emails />
    </Frame>
  );
}

export default function EmailsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <EmailsFrame />
    </Suspense>
  );
}
