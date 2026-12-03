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
// the platform's records; custom tags hold text an Admin has saved.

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
  login_invitation: "Login invitation",
  password_reset: "Password reset",
};

const RECIPIENTS: Record<BuiltInKind, string> = {
  invitation: "The client, when a campaign sends them an assessment",
  reminder: "The client, when an Admin or their coach presses “Send reminder” (at most once a day)",
  submitted: "Every Admin and the client’s coaches, when the client submits",
  report_ready: "The client, when an Admin releases their report",
  login_invitation: "A new team member or client, when an Admin creates their login by invitation (or sends it again)",
  password_reset: "Anyone who asks on the sign-in page, or whose password an Admin resets",
};

/** Who receives an email, in plain words. */
export function recipientsOf(kind: Context): string {
  return kind === "custom" ? "Clients an Admin chooses" : RECIPIENTS[kind];
}

/** The built-in emails, grouped by who receives them, for the Emails page. */
export const BUILT_IN_GROUPS: { title: string; kinds: BuiltInKind[] }[] = [
  { title: "To clients, about their assessment", kinds: ["invitation", "reminder", "report_ready"] },
  { title: "To the team", kinds: ["submitted"] },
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
      button("Open the dashboard", "team"),
      smallPrint("Results are never sent by email."),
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

/** A merge tag an Admin has made, with the text it stands for. */
export type CustomTagKind = "text" | "link" | "file";

export interface CustomTag {
  name: string;
  /** The text; or the web address of a link or a file. */
  value: string;
  /** Text (the default), a web address, or an uploaded file. */
  kind?: CustomTagKind;
  /** For a file: its name, which the email shows as the link. */
  fileName?: string | null;
}

export const CUSTOM_TAG_LIMITS = { name: 30, value: 300, fileName: 120 };

/** Files an Admin may upload for a merge tag: common documents and images, up to 4 MB. */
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
};

/** Problems with a custom merge tag an Admin wants to save. */
export function checkCustomTag(tag: CustomTag): string[] {
  const problems: string[] = [];
  if (!/^[a-z][a-z0-9 -]{0,29}$/.test(tag.name))
    problems.push(
      "A merge tag’s name uses lower-case letters, numbers, spaces or hyphens (at most 30), starting with a letter.",
    );
  if (DATA_TAGS.some((d) => d.tag === tag.name))
    problems.push(`{${tag.name}} is already a merge tag the platform fills in.`);
  const kind = tag.kind ?? "text";
  const value = tag.value.trim();
  if (kind === "text") {
    if (!value) problems.push("Give the merge tag the words it points to.");
    if (/[{}]/.test(value)) problems.push("The words cannot contain curly brackets.");
    problems.push(...wordingProblems(value));
  } else if (kind === "link") {
    if (!/^https:\/\/[^\s/$.?#][^\s]*$/i.test(value))
      problems.push("A web address starts with https://, for example https://calendly.com/pinnacle.");
  } else if (kind === "file") {
    const name = tag.fileName?.trim() ?? "";
    if (!name) problems.push("Choose a file to upload.");
    if (name.length > CUSTOM_TAG_LIMITS.fileName)
      problems.push(`The file’s name is at most ${CUSTOM_TAG_LIMITS.fileName} characters.`);
    if (/[{}<>]/.test(name)) problems.push("The file’s name cannot contain brackets.");
    if (value && !/^https?:\/\//.test(value)) problems.push("The file could not be stored.");
  } else problems.push("Choose words, a web address or a file.");
  if (value.length > CUSTOM_TAG_LIMITS.value) problems.push(`That is at most ${CUSTOM_TAG_LIMITS.value} characters.`);
  return problems;
}

/** The merge tags an email may use. */
export function tagsFor(context: Context, custom: CustomTag[]): string[] {
  return [...DATA_TAGS.filter((d) => d.usableIn.includes(context)).map((d) => d.tag), ...custom.map((c) => c.name)];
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
export function checkTemplate(context: Context, t: Template, custom: CustomTag[], name?: string): string[] {
  const problems: string[] = [];
  if (name !== undefined && !name.trim()) problems.push("Give the email a name.");
  if (name !== undefined && name.length > 80) problems.push("The name is at most 80 characters.");
  if (!t.subject.trim()) problems.push("Subject cannot be empty.");
  if (t.subject.length > SUBJECT_LIMIT) problems.push(`Subject is too long (at most ${SUBJECT_LIMIT} characters).`);
  if (/[\r\n]/.test(t.subject)) problems.push("The subject must be one line.");
  const text = plainText(t.body);
  if (!text.replace(/\{[^{}]*\}/g, "").trim()) problems.push("Write a message.");
  const allowed = new Set(tagsFor(context, custom));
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

function values(f: Fill, custom: CustomTag[]): (tag: string) => string {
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
      default: {
        const c = custom.find((t) => t.name === tag);
        if (!c) return "";
        return c.kind === "file" ? (c.fileName ?? "the file") : c.value;
      }
    }
  };
}

/** Where a merge tag that is a web address or a file leads; "" for text. */
function hrefs(custom: CustomTag[]): (tag: string) => string {
  return (tag) => {
    const c = custom.find((t) => t.name === tag);
    return c && (c.kind === "link" || c.kind === "file") ? c.value : "";
  };
}

/** Builds one email from a template. links says where each kind of button leads. */
export function build(
  t: Template,
  f: Fill,
  custom: CustomTag[],
  links: (target: ButtonTarget, url: string) => string,
): Email {
  const value = values(f, custom);
  const subject = t.subject
    .replace(/\{([^{}]*)\}/g, (_, tag: string) => titleCase(value(tag)))
    .replace(/\s+/g, " ")
    .trim();
  return { subject, ...render(t.body, { values: value, link: links, href: hrefs(custom) }) };
}

/** Where buttons lead, on the platform at siteUrl. */
export function siteLinks(siteUrl: string, loginLink = ""): (target: ButtonTarget, url: string) => string {
  return (target, url) => {
    switch (target) {
      case "sign-in":
        return new URL("/sign-in", siteUrl).toString();
      case "portal":
        return new URL("/portal", siteUrl).toString();
      case "team":
        return new URL("/team", siteUrl).toString();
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
  custom: CustomTag[] = [],
): Email {
  return build(
    template,
    { toName: facts.toName, clientName: facts.clientName, assessmentKind: facts.assessmentKind, dueOn: facts.dueOn },
    custom,
    siteLinks(siteUrl),
  );
}

/** Builds one login email. */
export function renderLoginEmail(
  facts: LoginEmailFacts,
  template: Template = DEFAULT_TEMPLATES[facts.kind],
  custom: CustomTag[] = [],
): Email {
  return build(template, { toName: facts.toName, linkHours: facts.validForHours }, custom, (target, url) =>
    target === "login-link" ? facts.link : siteLinks(new URL(facts.link).origin)(target, url),
  );
}

/** One email with an invented person filled in, for the Emails page and the editor's preview. */
export function sampleEmail(
  context: Context,
  t: Template,
  siteUrl: string,
  custom: CustomTag[],
  assessmentKind: "pre" | "post" = "pre",
): Email {
  const toName = context === "submitted" ? "Mike Ljubsa" : "Avery Fairbrook";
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
    custom,
    siteLinks(siteUrl, `${siteUrl}/set-password`),
  );
}
