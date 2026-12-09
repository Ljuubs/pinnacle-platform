// The email template library. Pure: no database, no sending.
//
// Rules (CLAUDE.md): emails never contain results, only that something is
// waiting and a link to sign in. British spelling; Pinnacle's voice.
//
// Six built-in emails go out automatically when something happens (the
// original wording is below; Admins can change it on the Emails page).
// Admins can also add their own emails to the library (Mike, 3 Dec 2026).
// Each email is a subject and a message written in the formatting editor
// (see doc.ts), with merge tags filled in for each person: data tags read
// the platform's records. Admins add no merge tags of their own (Mike,
// 3 Dec 2026): words and links are typed in the editor, and files are
// attached there as links.

import { longDate } from "../campaigns/status.ts";
import {
  button,
  buttonsIn,
  doc,
  lines,
  para,
  plainText,
  render,
  smallPrint,
  tagsIn,
  type ButtonTarget,
  type Doc,
} from "./doc.ts";

export type EmailKind = "invitation" | "reminder" | "submitted" | "report_ready" | "message";

export const EMAIL_KINDS: EmailKind[] = ["invitation", "reminder", "submitted", "report_ready", "message"];

/** What the database records for each email (see the email_outbox table). */
export interface EmailFacts {
  kind: EmailKind;
  toName: string;
  clientName: string;
  assessmentKind: "pre" | "post";
  dueOn: string | null;
  /** The client the email is about, for a button that opens their page. */
  clientId?: string | null;
}

export interface Email {
  subject: string;
  text: string;
  html: string;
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

/** An email the platform sends by itself. */
export type BuiltInKind = EmailKind | LoginEmailKind;

export const BUILT_IN_KINDS: BuiltInKind[] = [
  "invitation",
  "reminder",
  "report_ready",
  "submitted",
  "message",
  "login_invitation",
  "password_reset",
];

export const isBuiltIn = (k: string): k is BuiltInKind => (BUILT_IN_KINDS as string[]).includes(k);

/** Which email merge tags and buttons are checked against: a built-in email, or one an Admin added. */
export type Context = BuiltInKind | "custom";

export const BUILT_IN_NAME: Record<BuiltInKind, string> = {
  invitation: "Assessment invitation",
  reminder: "Reminder",
  report_ready: "Report ready",
  submitted: "Assessment submitted",
  message: "New message",
  login_invitation: "Login invitation",
  password_reset: "Password reset",
};

const RECIPIENTS: Record<BuiltInKind, string> = {
  invitation: "The client, when a campaign sends them an assessment",
  reminder: "The client, when an Admin or their coach presses “Send reminder” (at most once a day)",
  submitted: "Every Admin and the client’s coaches, when the client submits",
  report_ready: "The client, when an Admin releases their report",
  message:
    "A team member, when someone writes to them in Messages (one email until they have read it; the message itself is never sent)",
  login_invitation: "A new team member or client, when an Admin creates their login by invitation (or sends it again)",
  password_reset: "Anyone who asks on the sign-in page, or whose password an Admin resets",
};

const TO: Record<BuiltInKind, string> = {
  invitation: "the client",
  reminder: "the client",
  submitted: "Admins and the client’s coaches",
  report_ready: "the client",
  message: "the team member",
  login_invitation: "the new login",
  password_reset: "the person asking",
};

/** Who receives an email, in a few words, for each line of the library. */
export function recipientsShort(kind: Context): string {
  return kind === "custom" ? "the clients you choose" : TO[kind];
}

/** Who receives an email, in plain words. */
export function recipientsOf(kind: Context): string {
  return kind === "custom" ? "Clients an Admin chooses" : RECIPIENTS[kind];
}

/** The built-in emails, grouped by who receives them, for the Emails page. */
export const BUILT_IN_GROUPS: { title: string; kinds: BuiltInKind[] }[] = [
  { title: "To clients, about their assessment", kinds: ["invitation", "reminder", "report_ready"] },
  { title: "To the team", kinds: ["submitted", "message"] },
  { title: "Logins", kinds: ["login_invitation", "password_reset"] },
];

// ---- Templates

export interface Template {
  subject: string;
  body: Doc;
}

export const SUBJECT_LIMIT = 150;

const SIGN_OFF = lines("With warm regards,", "The Pinnacle team");

/** The original wording of the built-in emails (approved by Mike, 1 and 3 Dec 2026). Subjects are in title case. */
export const DEFAULT_TEMPLATES: Record<BuiltInKind, Template> = {
  invitation: {
    subject: "Your Summit {pre-program} Assessment",
    body: doc(
      para("Dear {first name},"),
      para("Your Summit {pre-program} assessment is now ready for you."),
      para("We would be grateful if you could complete it by {due date}."),
      para("Your answers are saved as you go, so you are welcome to pause and return to it at any time."),
      button("Sign in to begin", "sign-in"),
      SIGN_OFF,
    ),
  },
  reminder: {
    subject: "A Gentle Reminder: Your Summit {pre-program} Assessment",
    body: doc(
      para("Dear {first name},"),
      para("A gentle reminder that your Summit {pre-program} assessment is still awaiting completion."),
      para("We would be grateful if you could complete it by {due date}."),
      para("Any answers you have already given are saved, so you can continue from where you left off."),
      button("Sign in to continue", "sign-in"),
      SIGN_OFF,
    ),
  },
  report_ready: {
    subject: "Your Summit {pre-program} Report",
    body: doc(
      para("Dear {first name},"),
      para("Your Summit {pre-program} report has been reviewed by the Pinnacle team and is now ready for you."),
      button("Sign in to read your report", "sign-in"),
      smallPrint("For your privacy, the report itself is never sent by email."),
      SIGN_OFF,
    ),
  },
  submitted: {
    subject: "{client name} Has Submitted Their {pre-program} Assessment",
    body: doc(
      para("Dear {first name},"),
      para(
        "{client name} has submitted their Summit {pre-program} assessment. The report is ready for review in the team dashboard.",
      ),
      button("Open their page", "client"),
      smallPrint("Results are never sent by email."),
      SIGN_OFF,
    ),
  },
  message: {
    subject: "A New Message on the Pinnacle Platform",
    body: doc(
      para("Dear {first name},"),
      para("A member of the Pinnacle team has written to you on the platform."),
      button("Read the message", "messages"),
      smallPrint("For privacy, messages are never sent by email."),
      SIGN_OFF,
    ),
  },
  login_invitation: {
    subject: "Your Invitation to the Pinnacle Platform",
    body: doc(
      para("Dear {first name},"),
      para(
        "You have been invited to the Pinnacle platform. To begin, please choose your password using the link below.",
      ),
      para("The link is personal to you, so please do not forward it."),
      button("Choose your password", "login-link"),
      smallPrint("If you were not expecting this invitation, you may simply ignore this email."),
      SIGN_OFF,
    ),
  },
  password_reset: {
    subject: "Reset Your Pinnacle Password",
    body: doc(
      para("Dear {first name},"),
      para(
        "We received a request to reset the password for your Pinnacle login. You can choose a new one using the link below.",
      ),
      para(
        "For your security, the link works once and only for {link lifetime}. If it has expired, you can ask for a new one on the sign-in page.",
      ),
      button("Choose a new password", "login-link"),
      smallPrint("If you did not ask for this, you may ignore this email: your password stays as it is."),
      SIGN_OFF,
    ),
  },
};

/** A new email's starting point. */
export const NEW_TEMPLATE: Template = {
  subject: "",
  body: doc(para("Dear {first name},"), { type: "paragraph" }, button("Sign in", "sign-in"), SIGN_OFF),
};

// ---- Merge tags

/** Merge tags filled in from the platform's records. New ones are added in the code as the platform grows. */
export const DATA_TAGS: { tag: string; meaning: string; usableIn: Context[] }[] = [
  {
    tag: "first name",
    meaning:
      "The recipient’s first name. Where there is no name (a password reset asked for on the sign-in page), “Dear {first name},” becomes “Hello,”.",
    usableIn: [...BUILT_IN_KINDS, "custom"],
  },
  { tag: "full name", meaning: "The recipient’s full name.", usableIn: [...BUILT_IN_KINDS, "custom"] },
  { tag: "client name", meaning: "The full name of the client the email is about.", usableIn: ["submitted"] },
  {
    tag: "pre-program",
    meaning: "“pre-program” or “post-program”. Capitalised in subject lines.",
    usableIn: ["invitation", "reminder", "report_ready", "submitted"],
  },
  {
    tag: "due date",
    meaning:
      "The due date in full, such as 11 January 2027. A paragraph using it is left out when there is no due date.",
    usableIn: ["invitation", "reminder"],
  },
  { tag: "link lifetime", meaning: "How long the reset link works, such as “one hour”.", usableIn: ["password_reset"] },
  { tag: "cohort name", meaning: "The name of the cohort the email is sent to.", usableIn: ["custom"] },
  { tag: "cohort dates", meaning: "The cohort’s dates, such as 18 to 24 January 2027.", usableIn: ["custom"] },
];

/** Files an Admin may attach in the editor: common documents and images, up to 4 MB. */
export const EMAIL_FILE = {
  maxBytes: 4 * 1024 * 1024,
  types: {
    "application/pdf": "PDF",
    "application/msword": "Word",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
    "application/vnd.ms-powerpoint": "PowerPoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint",
    "application/vnd.ms-excel": "Excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
    "text/plain": "text",
    "text/csv": "CSV",
    "image/png": "image",
    "image/jpeg": "image",
    "image/gif": "image",
    "image/webp": "image",
  } as Record<string, string>,
  accept: ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.png,.jpg,.jpeg,.gif,.webp",
  nameLimit: 120,
};

/** The merge tags an email may use. */
export function tagsFor(context: Context): string[] {
  return DATA_TAGS.filter((d) => d.usableIn.includes(context)).map((d) => d.tag);
}

// ---- Checking

const FORBIDDEN: [RegExp, string][] = [
  [/\bscores?\b|\bpercentiles?\b|\bnarratives?\b/i, "Emails never mention scores or results."],
  [/retreat/i, "Summit has “immersions”, never “retreats”."],
  [/ceremon/i, "The house terms never use “ceremonies”."],
  [/assisted/i, "The category term is “psychedelic-enhanced”, never “assisted”."],
  [/therap|treatment/i, "Emails make no therapeutic claims."],
];

function wordingProblems(words: string): string[] {
  return FORBIDDEN.filter(([pattern]) => pattern.test(words)).map(([, why]) => why);
}

/** Problems with an email an Admin wants to save, in plain words; empty when it can be saved. The message must already be clean (cleanDoc). */
export function checkTemplate(context: Context, t: Template, name?: string): string[] {
  const problems: string[] = [];
  if (name !== undefined && !name.trim()) problems.push("Give the email a name.");
  if (name !== undefined && name.length > 80) problems.push("The name is at most 80 characters.");
  if (!t.subject.trim()) problems.push("Subject cannot be empty.");
  if (t.subject.length > SUBJECT_LIMIT) problems.push(`Subject is too long (at most ${SUBJECT_LIMIT} characters).`);
  if (/[\r\n]/.test(t.subject)) problems.push("The subject must be one line.");
  const text = plainText(t.body);
  if (!text.replace(/\{[^{}]*\}/g, "").trim()) problems.push("Write a message.");
  const allowed = new Set(tagsFor(context));
  const subjectTags = [...t.subject.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]);
  const unknown = [...new Set([...subjectTags, ...tagsIn(t.body)])].filter((tag) => !allowed.has(tag));
  if (unknown.length)
    problems.push(
      `${unknown.map((u) => `{${u}}`).join(", ")} cannot be used in this email. The merge tags it can use are listed beside the editor.`,
    );
  if (/[{}]/.test(t.subject.replace(/\{[^{}]*\}/g, "")))
    problems.push("A curly bracket is left on its own in the subject; merge tags look like {first name}.");
  const buttons = buttonsIn(t.body);
  const isLogin = context === "login_invitation" || context === "password_reset";
  if (isLogin && !buttons.some((b) => b.attrs.target === "login-link"))
    problems.push("A login email needs a button leading to their personal link to choose a password.");
  if (!isLogin && buttons.some((b) => b.attrs.target === "login-link"))
    problems.push("Only the login emails can carry a personal password link.");
  const toTeam = context === "submitted" || context === "message";
  if (!toTeam && buttons.some((b) => b.attrs.target === "messages"))
    problems.push("Only emails to the team can lead to Messages.");
  if (context !== "submitted" && buttons.some((b) => b.attrs.target === "client"))
    problems.push("Only the “Assessment submitted” email can lead to a client’s page.");
  problems.push(...wordingProblems(`${name ?? ""}\n${t.subject}\n${text}`));
  return [...new Set(problems)];
}

// ---- Rendering

/** "Avery Fairbrook" → "Avery". A name in brackets (such as "(fake)") is ignored. */
export function firstName(name: string): string {
  return (
    name
      .replace(/\([^)]*\)/g, "")
      .trim()
      .split(/\s+/)[0] || name.trim()
  );
}

function hours(n: number): string {
  if (n === 1) return "one hour";
  if (n === 24) return "one day";
  return `${n} hours`;
}

/** "pre-program" → "Pre-Program": merge tags in a subject follow its title case. */
const titleCase = (s: string) =>
  s.replace(/(^|[\s-])([a-z])/g, (_, before: string, letter: string) => before + letter.toUpperCase());

/** Everything a merge tag can be filled from; what an email does not know is left out. */
export interface Fill {
  toName: string;
  clientName?: string;
  assessmentKind?: "pre" | "post";
  dueOn?: string | null;
  linkHours?: number | null;
  cohortName?: string;
  cohortDates?: { startsOn: string; endsOn: string | null };
}

function cohortDates(d: { startsOn: string; endsOn: string | null }): string {
  if (!d.endsOn || d.endsOn === d.startsOn) return longDate(d.startsOn);
  const [a, b] = [longDate(d.startsOn), longDate(d.endsOn)];
  const [ad, am, ay] = a.split(" ");
  const [, bm, by] = b.split(" ");
  if (ay === by && am === bm) return `${ad} to ${b}`;
  if (ay === by) return `${ad} ${am} to ${b}`;
  return `${a} to ${b}`;
}

function values(f: Fill): (tag: string) => string {
  return (tag) => {
    switch (tag) {
      case "first name":
        return f.toName ? firstName(f.toName) : "";
      case "full name":
        return f.toName.trim();
      case "client name":
        return f.clientName ?? "";
      case "pre-program":
        return f.assessmentKind ? `${f.assessmentKind}-program` : "";
      case "due date":
        return f.dueOn ? longDate(f.dueOn) : "";
      case "link lifetime":
        return f.linkHours ? hours(f.linkHours) : "";
      case "cohort name":
        return f.cohortName ?? "";
      case "cohort dates":
        return f.cohortDates ? cohortDates(f.cohortDates) : "";
      default:
        return "";
    }
  };
}

/** Builds one email from a template. links says where each kind of button leads. */
export function build(t: Template, f: Fill, links: (target: ButtonTarget, url: string) => string): Email {
  const value = values(f);
  const subject = t.subject
    .replace(/\{([^{}]*)\}/g, (_, tag: string) => titleCase(value(tag)))
    .replace(/\s+/g, " ")
    .trim();
  return { subject, ...render(t.body, { values: value, link: links }) };
}

/** Where buttons lead, on the platform at siteUrl. */
export function siteLinks(
  siteUrl: string,
  loginLink = "",
  clientId: string | null = null,
): (target: ButtonTarget, url: string) => string {
  return (target, url) => {
    switch (target) {
      case "sign-in":
        return new URL("/sign-in", siteUrl).toString();
      case "portal":
        return new URL("/portal", siteUrl).toString();
      case "team":
        return new URL("/team", siteUrl).toString();
      case "messages":
        return new URL("/team/messages", siteUrl).toString();
      case "client":
        // Opens the client's page for whoever signs in (an Admin's or a coach's view).
        return new URL(clientId ? `/team/go/client/${clientId}` : "/team", siteUrl).toString();
      case "login-link":
        return loginLink;
      case "url":
        return url;
    }
  };
}

/** Builds one of the four assessment emails. siteUrl is the platform's address. */
export function renderEmail(
  facts: EmailFacts,
  siteUrl: string,
  template: Template = DEFAULT_TEMPLATES[facts.kind],
): Email {
  return build(
    template,
    { toName: facts.toName, clientName: facts.clientName, assessmentKind: facts.assessmentKind, dueOn: facts.dueOn },
    siteLinks(siteUrl, "", facts.clientId ?? null),
  );
}

/** Builds one login email. */
export function renderLoginEmail(facts: LoginEmailFacts, template: Template = DEFAULT_TEMPLATES[facts.kind]): Email {
  return build(template, { toName: facts.toName, linkHours: facts.validForHours }, (target, url) =>
    target === "login-link" ? facts.link : siteLinks(new URL(facts.link).origin)(target, url),
  );
}

/** One email with an invented person filled in, for the Emails page and the editor's preview. */
export function sampleEmail(
  context: Context,
  t: Template,
  siteUrl: string,
  assessmentKind: "pre" | "post" = "pre",
): Email {
  const toName = context === "submitted" || context === "message" ? "Mike Ljubsa" : "Avery Fairbrook";
  return build(
    t,
    {
      toName,
      clientName: "Avery Fairbrook",
      assessmentKind,
      dueOn: "2027-01-11",
      linkHours: context === "password_reset" ? 1 : null,
      cohortName: "Summit January 2027",
      cohortDates: { startsOn: "2027-01-18", endsOn: "2027-01-24" },
    },
    siteLinks(siteUrl, `${siteUrl}/set-password`),
  );
}
