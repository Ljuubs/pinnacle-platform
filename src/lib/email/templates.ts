// The wording of every notification email. Pure: no database, no sending.
//
// Rules (CLAUDE.md): emails never contain results, only that something is
// waiting and a link to sign in. British spelling; Pinnacle's voice.
// Draft wording, awaiting Mike's approval (build step 6).

import { longDate } from "../campaigns/status.ts";

export type EmailKind = "invitation" | "reminder" | "submitted" | "report_ready";

export const EMAIL_KINDS: EmailKind[] = ["invitation", "reminder", "submitted", "report_ready"];

/** What the database records for each email (see the email_outbox table). */
export interface EmailFacts {
  kind: EmailKind;
  toName: string;
  clientName: string;
  assessmentKind: "pre" | "post";
  dueOn: string | null;
}

export interface Email {
  subject: string;
  text: string;
  html: string;
}

/** Who receives each kind, in plain words, for the team's emails page. */
export const RECIPIENTS: Record<EmailKind, string> = {
  invitation: "The client, when a campaign sends them an assessment",
  reminder: "The client, when an Admin or their coach presses “Send reminder” (at most once a day)",
  submitted: "Every Admin and the client’s coaches, when the client submits",
  report_ready: "The client, when an Admin releases their report",
};

/** "Avery Fairbrook" → "Avery". A name in brackets (such as "(fake)") is ignored. */
export function firstName(name: string): string {
  return name.replace(/\([^)]*\)/g, "").trim().split(/\s+/)[0] || name.trim();
}

const programme = (kind: "pre" | "post") => (kind === "pre" ? "pre-program" : "post-program");
// Subjects are in title case (Mike, 1 Dec 2026).
const Programme = (kind: "pre" | "post") => (kind === "pre" ? "Pre-Program" : "Post-Program");

/** One email: paragraphs of plain text, then a link. */
interface Draft {
  subject: string;
  paragraphs: string[];
  link: { label: string; path: string };
  after?: string[];
}

function draft(facts: EmailFacts): Draft {
  const name = firstName(facts.toName);
  const which = programme(facts.assessmentKind);
  const Which = Programme(facts.assessmentKind);
  const due = facts.dueOn ? ` We would be grateful if you could complete it by ${longDate(facts.dueOn)}.` : "";
  switch (facts.kind) {
    case "invitation":
      return {
        subject: `Your Summit ${Which} Assessment`,
        paragraphs: [
          `Dear ${name},`,
          `Your Summit ${which} assessment is now ready for you.${due}`,
          "Your answers are saved as you go, so you are welcome to pause and return to it at any time.",
        ],
        link: { label: "Sign in to begin", path: "/sign-in" },
      };
    case "reminder":
      return {
        subject: `A Gentle Reminder: Your Summit ${Which} Assessment`,
        paragraphs: [
          `Dear ${name},`,
          `A gentle reminder that your Summit ${which} assessment is still awaiting completion.${due}`,
          "Any answers you have already given are saved, so you can continue from where you left off.",
        ],
        link: { label: "Sign in to continue", path: "/sign-in" },
      };
    case "submitted":
      return {
        subject: `${facts.clientName} Has Submitted Their ${Which} Assessment`,
        paragraphs: [
          `Dear ${name},`,
          `${facts.clientName} has submitted their Summit ${which} assessment. The report is ready for review in the team dashboard.`,
        ],
        link: { label: "Open the dashboard", path: "/team" },
        after: ["Results are never sent by email."],
      };
    case "report_ready":
      return {
        subject: `Your Summit ${Which} Report`,
        paragraphs: [
          `Dear ${name},`,
          `Your Summit ${which} report has been reviewed by the Pinnacle team and is now ready for you.`,
        ],
        link: { label: "Sign in to read your report", path: "/sign-in" },
        after: ["For your privacy, the report itself is never sent by email."],
      };
  }
}

const SIGN_OFF = ["With warm regards,", "The Pinnacle team"];

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Builds the subject, plain-text and HTML versions of one email. siteUrl is the platform's address. */
export function renderEmail(facts: EmailFacts, siteUrl: string): Email {
  const d = draft(facts);
  const url = new URL(d.link.path, siteUrl).toString();
  const text = [...d.paragraphs, `${d.link.label}: ${url}`, ...(d.after ?? []), `${SIGN_OFF[0]}\n${SIGN_OFF[1]}`].join("\n\n");
  const p = (s: string) => `<p style="margin:0 0 16px">${escape(s)}</p>`;
  const html = [
    `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#000;max-width:560px">`,
    ...d.paragraphs.map(p),
    `<p style="margin:24px 0"><a href="${escape(url)}" style="background:#000;color:#fff;padding:10px 18px;text-decoration:none;display:inline-block">${escape(d.link.label)}</a></p>`,
    ...(d.after ?? []).map((s) => `<p style="margin:0 0 16px;color:#616b84;font-size:13px">${escape(s)}</p>`),
    `<p style="margin:24px 0 0">${escape(SIGN_OFF[0])}<br>${escape(SIGN_OFF[1])}</p>`,
    `</div>`,
  ].join("\n");
  return { subject: d.subject, text, html };
}

// ---- Login emails (build step 10): an invitation to set a password, and a
// password-reset link. Each carries a link to the set-password page. An
// invitation link works until it is used; a reset link works once, for a
// limited time (Supabase's email link lifetime, one hour by default).

export type LoginEmailKind = "login_invitation" | "password_reset";

export interface LoginEmailFacts {
  kind: LoginEmailKind;
  toName: string;
  /** The full one-time link to the set-password page. */
  link: string;
  /** How long the link works, in hours; null for a link that does not run out (invitations). */
  validForHours: number | null;
}

export const LOGIN_EMAIL_RECIPIENTS: Record<LoginEmailKind, string> = {
  login_invitation: "A new team member or client, when an Admin creates their login by invitation (or sends it again)",
  password_reset: "Anyone who asks on the sign-in page, or whose password an Admin resets",
};

function hours(n: number): string {
  if (n === 1) return "one hour";
  if (n === 24) return "one day";
  return `${n} hours`;
}

/** Builds the subject, plain-text and HTML versions of one login email. */
export function renderLoginEmail(facts: LoginEmailFacts): Email {
  const name = facts.toName ? firstName(facts.toName) : "";
  const greeting = name ? `Dear ${name},` : "Hello,";
  const lasts =
    facts.validForHours === null
      ? "The link is personal to you, so please do not forward it."
      : `For your security, the link works once and only for ${hours(facts.validForHours)}. If it has expired, you can ask for a new one on the sign-in page.`;
  const d =
    facts.kind === "login_invitation"
      ? {
          subject: "Your Invitation to the Pinnacle Platform",
          paragraphs: [
            greeting,
            "You have been invited to the Pinnacle platform. To begin, please choose your password using the link below.",
            lasts,
          ],
          label: "Choose your password",
          after: ["If you were not expecting this invitation, you may simply ignore this email."],
        }
      : {
          subject: "Reset Your Pinnacle Password",
          paragraphs: [greeting, "We received a request to reset the password for your Pinnacle login. You can choose a new one using the link below.", lasts],
          label: "Choose a new password",
          after: ["If you did not ask for this, you may ignore this email: your password stays as it is."],
        };
  const text = [...d.paragraphs, `${d.label}: ${facts.link}`, ...d.after, `${SIGN_OFF[0]}\n${SIGN_OFF[1]}`].join("\n\n");
  const p = (s: string) => `<p style="margin:0 0 16px">${escape(s)}</p>`;
  const html = [
    `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#000;max-width:560px">`,
    ...d.paragraphs.map(p),
    `<p style="margin:24px 0"><a href="${escape(facts.link)}" style="background:#000;color:#fff;padding:10px 18px;text-decoration:none;display:inline-block">${escape(d.label)}</a></p>`,
    ...d.after.map((s) => `<p style="margin:0 0 16px;color:#616b84;font-size:13px">${escape(s)}</p>`),
    `<p style="margin:24px 0 0">${escape(SIGN_OFF[0])}<br>${escape(SIGN_OFF[1])}</p>`,
    `</div>`,
  ].join("\n");
  return { subject: d.subject, text, html };
}
