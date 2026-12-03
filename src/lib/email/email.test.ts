import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { readEmailSettings } from "./settings.ts";
import {
  checkWording,
  DEFAULT_WORDING,
  EMAIL_KINDS,
  firstName,
  renderEmail,
  renderLoginEmail,
  WORDING_KINDS,
  type EmailFacts,
  type LoginEmailKind,
} from "./templates.ts";

const facts = (kind: EmailFacts["kind"], over: Partial<EmailFacts> = {}): EmailFacts => ({
  kind,
  toName: "Avery Fairbrook (fake)",
  clientName: "Avery Fairbrook (fake)",
  assessmentKind: "pre",
  dueOn: "2027-01-11",
  ...over,
});

describe("notification emails", () => {
  test("every email greets by first name, links to the site, and signs off", () => {
    for (const kind of EMAIL_KINDS) {
      const email = renderEmail(facts(kind), "https://example.org");
      assert.match(email.text, /^Dear Avery,/);
      assert.match(email.text, /https:\/\/example\.org\/(sign-in|team)/);
      assert.match(email.text, /The Pinnacle team$/);
      assert.match(email.html, /href="https:\/\/example\.org\//);
      assert.ok(email.subject.length > 0 && email.subject.length < 90);
    }
  });

  test("emails never contain results, numbers or forbidden words", () => {
    for (const kind of EMAIL_KINDS) {
      for (const assessmentKind of ["pre", "post"] as const) {
        const { subject, text } = renderEmail(facts(kind, { assessmentKind }), "https://example.org");
        const all = `${subject}\n${text}`;
        assert.doesNotMatch(all, /score|range|narrative|percent|%/i);
        assert.doesNotMatch(all, /retreat|ceremon|assisted|therap|treatment/i);
        // The only digits are the due date's day and year.
        assert.deepEqual(all.replace(/11 January 2027/g, "").match(/\d/g), null);
      }
    }
  });

  test("British spelling and the right programme", () => {
    const post = renderEmail(facts("report_ready", { assessmentKind: "post" }), "https://example.org");
    assert.equal(post.subject, "Your Summit Post-Program Report");
    assert.doesNotMatch(renderEmail(facts("invitation"), "https://example.org").text, /\bprogramme\b/i);
  });

  test("subjects are in title case", () => {
    const subjects = EMAIL_KINDS.map((kind) => renderEmail(facts(kind, { clientName: "Avery Fairbrook" }), "https://example.org").subject);
    assert.deepEqual(subjects, [
      "Your Summit Pre-Program Assessment",
      "A Gentle Reminder: Your Summit Pre-Program Assessment",
      "Avery Fairbrook Has Submitted Their Pre-Program Assessment",
      "Your Summit Pre-Program Report",
    ]);
  });

  test("the due date is shown in full when there is one, and left out otherwise", () => {
    assert.match(renderEmail(facts("invitation"), "https://example.org").text, /by 11 January 2027/);
    assert.doesNotMatch(renderEmail(facts("invitation", { dueOn: null }), "https://example.org").text, /complete it by/);
  });

  test("names are escaped in the HTML version", () => {
    const email = renderEmail(facts("submitted", { clientName: "<b>Avery</b> & co" }), "https://example.org");
    assert.match(email.html, /&lt;b&gt;Avery&lt;\/b&gt; &amp; co/);
    assert.doesNotMatch(email.html, /<b>Avery/);
  });

  test("first names", () => {
    assert.equal(firstName("Avery Fairbrook (fake)"), "Avery");
    assert.equal(firstName("Mike"), "Mike");
  });
});

describe("login emails", () => {
  const link = "https://example.org/set-password?type=recovery&token=abc123";
  const kinds: LoginEmailKind[] = ["login_invitation", "password_reset"];

  test("each carries its link and no results; only the reset link runs out", () => {
    for (const kind of kinds) {
      const email = renderLoginEmail({ kind, toName: "Casey Coach (fake)", link, validForHours: kind === "password_reset" ? 1 : null });
      assert.match(email.text, /^Dear Casey,/);
      assert.ok(email.text.includes(link));
      assert.ok(email.html.includes(link.replace(/&/g, "&amp;")));
      if (kind === "password_reset") assert.match(email.text, /only for one hour/);
      else assert.doesNotMatch(email.text, /hour|expire/);
      assert.match(email.text, /The Pinnacle team$/);
      assert.doesNotMatch(`${email.subject}\n${email.text}`, /score|range|narrative|percent|retreat|ceremon|assisted|therap|treatment/i);
    }
  });

  test("subjects are in title case; a reset asked for from the sign-in page has no name", () => {
    assert.equal(renderLoginEmail({ kind: "login_invitation", toName: "Casey", link, validForHours: null }).subject, "Your Invitation to the Pinnacle Platform");
    const reset = renderLoginEmail({ kind: "password_reset", toName: "", link, validForHours: 24 });
    assert.equal(reset.subject, "Reset Your Pinnacle Password");
    assert.match(reset.text, /^Hello,/);
    assert.match(reset.text, /only for one day/);
  });
});

describe("email settings", () => {
  test("no key means nothing is sent; defaults for sender and site", () => {
    const s = readEmailSettings({});
    assert.equal(s.apiKey, null);
    assert.match(s.from, /mike@pinnaclepsychedelicleaders\.com/);
    assert.equal(readEmailSettings({ SITE_URL: "https://x.org/" }).siteUrl, "https://x.org");
    assert.equal(readEmailSettings({ RESEND_API_KEY: " re_abc\n" }).apiKey, "re_abc");
    assert.throws(() => readEmailSettings({ SITE_URL: "not a site" }));
  });
});

describe("edited wording", () => {
  test("the original wording passes its own checks", () => {
    for (const kind of WORDING_KINDS) assert.deepEqual(checkWording(kind, DEFAULT_WORDING[kind]), []);
  });

  test("an edit is used, with placeholders filled in and line breaks kept", () => {
    const wording = {
      ...DEFAULT_WORDING.invitation,
      subject: "Welcome, {first name}: Your {Pre-Program} Questions",
      body: "Hello {first name},\n\nPlease begin your {pre-program} assessment.\nIt is due on {due date}.",
      signOff: "Warmly,\nSharon",
    };
    const email = renderEmail(facts("invitation", { assessmentKind: "post" }), "https://example.org", wording);
    assert.equal(email.subject, "Welcome, Avery: Your Post-Program Questions");
    assert.match(email.text, /^Hello Avery,\n\nPlease begin your post-program assessment\.\nIt is due on 11 January 2027\./);
    assert.match(email.text, /Warmly,\nSharon$/);
    assert.match(email.html, /assessment\.<br>It is due/);
    const noDue = renderEmail(facts("invitation", { dueOn: null }), "https://example.org", wording);
    assert.doesNotMatch(noDue.text, /due on/);
    assert.match(noDue.text, /Please begin/);
  });

  test("a reset asked for on the sign-in page greets with Hello, whatever the wording", () => {
    const email = renderLoginEmail({ kind: "password_reset", toName: "", link: "https://example.org/x", validForHours: 1 }, DEFAULT_WORDING.password_reset);
    assert.match(email.text, /^Hello,/);
  });

  test("checks refuse unknown placeholders, empty fields, results and the forbidden words", () => {
    const base = DEFAULT_WORDING.invitation;
    assert.match(checkWording("invitation", { ...base, body: "Your {score} is ready" }).join(" "), /\{score\} cannot be used/);
    assert.match(checkWording("invitation", { ...base, body: "Dear {client name}" }).join(" "), /\{client name\} cannot be used/);
    assert.match(checkWording("invitation", { ...base, subject: " " }).join(" "), /Subject cannot be empty/);
    assert.match(checkWording("invitation", { ...base, note: "Your scores are inside." }).join(" "), /never mention scores/);
    assert.match(checkWording("reminder", { ...DEFAULT_WORDING.reminder, body: "Before the retreat" }).join(" "), /immersions/);
    assert.match(checkWording("submitted", { ...DEFAULT_WORDING.submitted, body: "Psychedelic-assisted" }).join(" "), /enhanced/);
    assert.match(checkWording("invitation", { ...base, body: "Dear {first name" }).join(" "), /curly bracket/);
    assert.match(checkWording("invitation", { ...base, subject: "Two\nlines" }).join(" "), /one line/);
    assert.match(checkWording("invitation", { ...base, body: "x".repeat(3001) }).join(" "), /too long/);
  });
});
