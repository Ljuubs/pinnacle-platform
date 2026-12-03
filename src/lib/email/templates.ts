// The wording of every notification email. Pure: no database, no sending.
//
// Rules (CLAUDE.md): emails never contain results, only that something is
// waiting and a link to sign in. British spelling; Pinnacle's voice.
// The original wording is below; Admins can change it on the Emails page.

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

// ---- Wording. Admins can change the wording of every email on the Emails
// page (Mike, 3 Dec 2026). What they save is kept in the database (table
// email_wording); an email without saved wording uses the original wording
// below. Wording is plain text with a few {placeholders} filled in for each
// email; nothing about results can ever be filled in.

/** Every email whose wording can be changed. */
export type WordingKind = EmailKind | LoginEmailKind;

export const WORDING_KINDS: WordingKind[] = [
  "invitation",
  "reminder",
  "report_ready",
  "submitted",
  "login_invitation",
  "password_reset",
];

export interface Wording {
  subject: string;
  /** Paragraphs before the button, separated by a blank line. */
  body: string;
  /** The words on the button (the link). */
  button: string;
  /** Optional small print after the button. */
  note: string;
  /** The closing lines, e.g. "With warm regards," and "The Pinnacle team". */
  signOff: string;
}

export const WORDING_LIMITS = {
  subject: 150,
  body: 3000,
  button: 60,
  note: 600,
  signOff: 200,
} as const;

const SIGN_OFF = "With warm regards,\nThe Pinnacle team";

/** The original wording (approved by Mike, 1 and 3 Dec 2026). Subjects are in title case (Mike, 1 Dec 2026). */
export const DEFAULT_WORDING: Record<WordingKind, Wording> = {
  invitation: {
    subject: "Your Summit {Pre-Program} Assessment",
    body: [
      "Dear {first name},",
      "Your Summit {pre-program} assessment is now ready for you. We would be grateful if you could complete it by {due date}.",
      "Your answers are saved as you go, so you are welcome to pause and return to it at any time.",
    ].join("\n\n"),
    button: "Sign in to begin",
    note: "",
    signOff: SIGN_OFF,
  },
  reminder: {
    subject: "A Gentle Reminder: Your Summit {Pre-Program} Assessment",
    body: [
      "Dear {first name},",
      "A gentle reminder that your Summit {pre-program} assessment is still awaiting completion. We would be grateful if you could complete it by {due date}.",
      "Any answers you have already given are saved, so you can continue from where you left off.",
    ].join("\n\n"),
    button: "Sign in to continue",
    note: "",
    signOff: SIGN_OFF,
  },
  report_ready: {
    subject: "Your Summit {Pre-Program} Report",
    body: [
      "Dear {first name},",
      "Your Summit {pre-program} report has been reviewed by the Pinnacle team and is now ready for you.",
    ].join("\n\n"),
    button: "Sign in to read your report",
    note: "For your privacy, the report itself is never sent by email.",
    signOff: SIGN_OFF,
  },
  submitted: {
    subject: "{client name} Has Submitted Their {Pre-Program} Assessment",
    body: [
      "Dear {first name},",
      "{client name} has submitted their Summit {pre-program} assessment. The report is ready for review in the team dashboard.",
    ].join("\n\n"),
    button: "Open the dashboard",
    note: "Results are never sent by email.",
    signOff: SIGN_OFF,
  },
  login_invitation: {
    subject: "Your Invitation to the Pinnacle Platform",
    body: [
      "Dear {first name},",
      "You have been invited to the Pinnacle platform. To begin, please choose your password using the link below.",
      "The link is personal to you, so please do not forward it.",
    ].join("\n\n"),
    button: "Choose your password",
    note: "If you were not expecting this invitation, you may simply ignore this email.",
    signOff: SIGN_OFF,
  },
  password_reset: {
    subject: "Reset Your Pinnacle Password",
    body: [
      "Dear {first name},",
      "We received a request to reset the password for your Pinnacle login. You can choose a new one using the link below.",
      "For your security, the link works once and only for {link lifetime}. If it has expired, you can ask for a new one on the sign-in page.",
    ].join("\n\n"),
    button: "Choose a new password",
    note: "If you did not ask for this, you may ignore this email: your password stays as it is.",
    signOff: SIGN_OFF,
  },
};

/** The placeholders, what each becomes, and which emails may use it. */
export const PLACEHOLDERS: {
  tag: string;
  meaning: string;
  kinds: WordingKind[];
}[] = [
  {
    tag: "{first name}",
    meaning:
      "The recipient’s first name. In a password reset asked for on the sign-in page there is no name, so “Dear {first name},” becomes “Hello,”.",
    kinds: WORDING_KINDS,
  },
  {
    tag: "{client name}",
    meaning: "The client’s full name.",
    kinds: ["submitted"],
  },
  {
    tag: "{pre-program}",
    meaning: "“pre-program” or “post-program”.",
    kinds: ["invitation", "reminder", "report_ready", "submitted"],
  },
  {
    tag: "{Pre-Program}",
    meaning: "“Pre-Program” or “Post-Program”, for subjects in title case.",
    kinds: ["invitation", "reminder", "report_ready", "submitted"],
  },
  {
    tag: "{due date}",
    meaning:
      "The due date in full, such as 11 January 2027. A sentence containing it is left out when there is no due date.",
    kinds: ["invitation", "reminder"],
  },
  {
    tag: "{link lifetime}",
    meaning: "How long the reset link works, such as “one hour”.",
    kinds: ["password_reset"],
  },
];

export const WORDING_NAME: Record<WordingKind, string> = {
  invitation: "Assessment invitation",
  reminder: "Reminder",
  report_ready: "Report ready",
  submitted: "Assessment submitted",
  login_invitation: "Login invitation",
  password_reset: "Password reset",
};

/** Who receives an email, in plain words. */
export function recipientsOf(kind: WordingKind): string {
  return kind === "login_invitation" || kind === "password_reset" ? LOGIN_EMAIL_RECIPIENTS[kind] : RECIPIENTS[kind];
}

/** The emails, grouped by who receives them, for the Emails page. */
export const WORDING_GROUPS: { title: string; kinds: WordingKind[] }[] = [
  {
    title: "To clients, about their assessment",
    kinds: ["invitation", "reminder", "report_ready"],
  },
  { title: "To the team", kinds: ["submitted"] },
  { title: "Logins", kinds: ["login_invitation", "password_reset"] },
];

const FORBIDDEN: [RegExp, string][] = [
  [/\bscores?\b|\bpercentiles?\b|\bnarratives?\b/i, "Emails never mention scores or results."],
  [/retreat/i, "Summit has “immersions”, never “retreats”."],
  [/ceremon/i, "The house terms never use “ceremonies”."],
  [/assisted/i, "The category term is “psychedelic-enhanced”, never “assisted”."],
  [/therap|treatment/i, "Emails make no therapeutic claims."],
];

/** Problems with wording an Admin wants to save, in plain words; empty when it can be saved. */
export function checkWording(kind: WordingKind, w: Wording): string[] {
  const problems: string[] = [];
  const named: [keyof Wording, string][] = [
    ["subject", "Subject"],
    ["body", "Message"],
    ["button", "Button"],
    ["note", "Small print"],
    ["signOff", "Sign-off"],
  ];
  for (const [field, label] of named) {
    const value = w[field];
    if (value.length > WORDING_LIMITS[field])
      problems.push(`${label} is too long (at most ${WORDING_LIMITS[field]} characters).`);
    if (["subject", "body", "button", "signOff"].includes(field) && !value.trim())
      problems.push(`${label} cannot be empty.`);
  }
  if (/[\r\n]/.test(w.subject) || /[\r\n]/.test(w.button))
    problems.push("The subject and the button must each be one line.");
  const allowed = new Set(PLACEHOLDERS.filter((p) => p.kinds.includes(kind)).map((p) => p.tag));
  const all = [w.subject, w.body, w.button, w.note, w.signOff].join("\n");
  const unknown = [...new Set(all.match(/\{[^{}]*\}/g) ?? [])].filter((tag) => !allowed.has(tag));
  if (unknown.length)
    problems.push(
      `${unknown.join(", ")} cannot be used in this email. The placeholders it can use are listed beside the form.`,
    );
  if (/[{}]/.test(all.replace(/\{[^{}]*\}/g, "")))
    problems.push("A curly bracket is left on its own; placeholders look like {first name}.");
  for (const [pattern, why] of FORBIDDEN) if (pattern.test(all)) problems.push(why);
  return problems;
}

/** "Avery Fairbrook" → "Avery". A name in brackets (such as "(fake)") is ignored. */
export function firstName(name: string): string {
  return (
    name
      .replace(/\([^)]*\)/g, "")
      .trim()
      .split(/\s+/)[0] || name.trim()
  );
}

interface Fill {
  firstName: string;
  clientName?: string;
  assessmentKind?: "pre" | "post";
  dueOn?: string | null;
  linkHours?: number | null;
}

function hours(n: number): string {
  if (n === 1) return "one hour";
  if (n === 24) return "one day";
  return `${n} hours`;
}

function fillIn(text: string, f: Fill): string {
  const values: Record<string, string> = {
    "{first name}": f.firstName,
    "{client name}": f.clientName ?? "",
    "{pre-program}": f.assessmentKind === "post" ? "post-program" : "pre-program",
    "{Pre-Program}": f.assessmentKind === "post" ? "Post-Program" : "Pre-Program",
    "{due date}": f.dueOn ? longDate(f.dueOn) : "",
    "{link lifetime}": f.linkHours ? hours(f.linkHours) : "",
  };
  return text.replace(/\{[^{}]*\}/g, (tag) => values[tag] ?? "");
}

/** Paragraphs of a field, with placeholders filled in; a sentence with {due date} is left out when there is none. */
function paragraphs(text: string, f: Fill): string[] {
  return text
    .split(/\n\s*\n/)
    .map((para) => {
      let p = para.trim();
      if (!f.firstName && /^Dear \{first name\},?$/.test(p)) return "Hello,";
      if (!f.dueOn && p.includes("{due date}")) {
        p = p
          .split(/(?<=[.!?])\s+/)
          .filter((sentence) => !sentence.includes("{due date}"))
          .join(" ");
      }
      return fillIn(p, f).trim();
    })
    .filter(Boolean);
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Builds the subject, plain text and HTML of one email from its wording. */
function build(w: Wording, f: Fill, url: string): Email {
  const body = paragraphs(w.body, f);
  const note = paragraphs(w.note, f);
  const signOff = fillIn(w.signOff.trim(), f);
  const button = fillIn(w.button.trim(), f);
  const text = [...body, `${button}: ${url}`, ...note, signOff].join("\n\n");
  const lines = (s: string) => escape(s).replace(/\n/g, "<br>");
  const html = [
    `<div style="font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#000;max-width:560px">`,
    ...body.map((s) => `<p style="margin:0 0 16px">${lines(s)}</p>`),
    `<p style="margin:24px 0"><a href="${escape(url)}" style="background:#000;color:#fff;padding:10px 18px;text-decoration:none;display:inline-block">${escape(button)}</a></p>`,
    ...note.map((s) => `<p style="margin:0 0 16px;color:#616b84;font-size:13px">${lines(s)}</p>`),
    `<p style="margin:24px 0 0">${lines(signOff)}</p>`,
    `</div>`,
  ].join("\n");
  return {
    subject: fillIn(w.subject, f).replace(/\s+/g, " ").trim(),
    text,
    html,
  };
}

const LINK_PATH: Record<EmailKind, string> = {
  invitation: "/sign-in",
  reminder: "/sign-in",
  submitted: "/team",
  report_ready: "/sign-in",
};

/** Builds the subject, plain-text and HTML versions of one email. siteUrl is the platform's address. */
export function renderEmail(facts: EmailFacts, siteUrl: string, wording: Wording = DEFAULT_WORDING[facts.kind]): Email {
  const url = new URL(LINK_PATH[facts.kind], siteUrl).toString();
  return build(
    wording,
    {
      firstName: firstName(facts.toName),
      clientName: facts.clientName,
      assessmentKind: facts.assessmentKind,
      dueOn: facts.dueOn,
    },
    url,
  );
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

/** Builds the subject, plain-text and HTML versions of one login email. */
export function renderLoginEmail(facts: LoginEmailFacts, wording: Wording = DEFAULT_WORDING[facts.kind]): Email {
  return build(
    wording,
    {
      firstName: facts.toName ? firstName(facts.toName) : "",
      linkHours: facts.validForHours,
    },
    facts.link,
  );
}

/** One email with an invented person filled in, for the Emails page and the wording preview. */
export function sampleEmail(
  kind: WordingKind,
  wording: Wording,
  siteUrl: string,
  assessmentKind: "pre" | "post" = "pre",
): Email {
  if (kind === "login_invitation" || kind === "password_reset") {
    const link = `${siteUrl}/set-password`;
    return renderLoginEmail(
      { kind, toName: "Avery Fairbrook", link, validForHours: kind === "password_reset" ? 1 : null },
      wording,
    );
  }
  const toName = kind === "submitted" ? "Mike Ljubsa" : "Avery Fairbrook";
  return renderEmail(
    { kind, toName, clientName: "Avery Fairbrook", assessmentKind, dueOn: "2027-01-11" },
    siteUrl,
    wording,
  );
}
