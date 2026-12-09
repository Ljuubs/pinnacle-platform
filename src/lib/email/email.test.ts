import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { readEmailSettings } from "./settings.ts";
import { button, cleanDoc, doc, DocError, para } from "./doc.ts";
import {
  BUILT_IN_KINDS,
  checkTemplate,
  DEFAULT_TEMPLATES,
  EMAIL_KINDS,
  firstName,
  renderEmail,
  renderLoginEmail,
  sampleEmail,
  type EmailFacts,
  type LoginEmailKind,
  type Template,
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
    const subjects = EMAIL_KINDS.map(
      (kind) => renderEmail(facts(kind, { clientName: "Avery Fairbrook" }), "https://example.org").subject,
    );
    assert.deepEqual(subjects, [
      "Your Summit Pre-Program Assessment",
      "A Gentle Reminder: Your Summit Pre-Program Assessment",
      "Avery Fairbrook Has Submitted Their Pre-Program Assessment",
      "Your Summit Pre-Program Report",
      "A New Message on the Pinnacle Platform",
    ]);
  });

  test("team emails lead to the client's page or to Messages, and never carry the message", () => {
    const submitted = renderEmail(facts("submitted", { clientId: "c0ffee00-0000-4000-8000-000000000001" }), "https://example.org");
    assert.match(submitted.text, /https:\/\/example\.org\/team\/go\/client\/c0ffee00-0000-4000-8000-000000000001/);
    const message = renderEmail(facts("message"), "https://example.org");
    assert.match(message.text, /https:\/\/example\.org\/team\/messages/);
    assert.doesNotMatch(message.text, /Avery Fairbrook/);
  });

  test("only team emails may lead to Messages or a client's page", () => {
    const withButton = (target: "messages" | "client"): Template => ({
      subject: "Hello",
      body: doc(para("Dear {first name},"), button("Open", target)),
    });
    assert.ok(checkTemplate("invitation", withButton("messages")).some((p) => /Messages/.test(p)));
    assert.ok(checkTemplate("custom", withButton("client"), "Note").some((p) => /client’s page/.test(p)));
    assert.deepEqual(checkTemplate("message", withButton("messages")), []);
    assert.deepEqual(checkTemplate("submitted", withButton("client")), []);
  });

  test("the due date is shown in full when there is one, and left out otherwise", () => {
    assert.match(renderEmail(facts("invitation"), "https://example.org").text, /by 11 January 2027/);
    assert.doesNotMatch(
      renderEmail(facts("invitation", { dueOn: null }), "https://example.org").text,
      /complete it by/,
    );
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
      const email = renderLoginEmail({
        kind,
        toName: "Casey Coach (fake)",
        link,
        validForHours: kind === "password_reset" ? 1 : null,
      });
      assert.match(email.text, /^Dear Casey,/);
      assert.ok(email.text.includes(link));
      assert.ok(email.html.includes(link.replace(/&/g, "&amp;")));
      if (kind === "password_reset") assert.match(email.text, /only for one hour/);
      else assert.doesNotMatch(email.text, /hour|expire/);
      assert.match(email.text, /The Pinnacle team$/);
      assert.doesNotMatch(
        `${email.subject}\n${email.text}`,
        /score|range|narrative|percent|retreat|ceremon|assisted|therap|treatment/i,
      );
    }
  });

  test("subjects are in title case; a reset asked for from the sign-in page has no name", () => {
    assert.equal(
      renderLoginEmail({ kind: "login_invitation", toName: "Casey", link, validForHours: null }).subject,
      "Your Invitation to the Pinnacle Platform",
    );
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

describe("the template library", () => {
  test("the original wording passes its own checks", () => {
    for (const kind of BUILT_IN_KINDS) assert.deepEqual(checkTemplate(kind, DEFAULT_TEMPLATES[kind]), [], kind);
  });

  test("an edited message: formatting, lists, links, buttons and merge tags", () => {
    const template = {
      subject: "Welcome, {first name}: Your {pre-program} Questions for {cohort name}",
      body: cleanDoc({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Hello " },
              { type: "mergeTag", attrs: { tag: "first name" } },
              { type: "text", text: "," },
            ],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Please read ", marks: [{ type: "bold" }] },
              {
                type: "text",
                text: "this",
                marks: [{ type: "link", attrs: { href: "https://example.org/a?b=1&c=2" } }, { type: "italic" }],
              },
              { type: "text", text: " <script>", marks: [{ type: "size", attrs: { size: "large" } }] },
            ],
          },
          {
            type: "bulletList",
            content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }] }],
          },
          {
            type: "orderedList",
            content: [
              { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "First" }] }] },
            ],
          },
          { type: "emailButton", attrs: { text: "See the venue", target: "url", url: "https://example.org/venue" } },
          { type: "emailButton", attrs: { text: "Your portal", target: "portal", url: "ignored" } },
        ],
      }),
    };
    const email = sampleEmail("custom", template, "https://site.example", "post");
    assert.equal(email.subject, "Welcome, Avery: Your Post-Program Questions for Summit January 2027");
    assert.match(email.html, /<strong>Please read <\/strong>/);
    assert.match(email.html, /<a href="https:\/\/example\.org\/a\?b=1&amp;c=2"[^>]*><em>this<\/em><\/a>/);
    assert.match(email.html, /font-size:19px">  ?&lt;script&gt;/);
    assert.doesNotMatch(email.html, /<script/);
    assert.match(email.html, /<ul[^>]*><li[^>]*>One<\/li><\/ul>/);
    assert.match(email.html, /<ol[^>]*><li[^>]*>First<\/li><\/ol>/);
    assert.match(
      email.text,
      /^Hello Avery,\n\nPlease read this \(https:\/\/example\.org\/a\?b=1&c=2\) <script>\n\n- One\n\n1\. First\n\nSee the venue: https:\/\/example\.org\/venue\n\nYour portal: https:\/\/site\.example\/portal$/,
    );
  });

  test("the editor's output is checked: unknown parts, unsafe links and empty buttons are refused", () => {
    const bad = (content: unknown[]) => () => cleanDoc({ type: "doc", content });
    assert.throws(bad([{ type: "image", attrs: { src: "x" } }]), DocError);
    assert.throws(
      bad([
        {
          type: "paragraph",
          content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }],
        },
      ]),
      /full web address/,
    );
    assert.throws(
      bad([{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "highlight" }] }] }]),
      /Unknown text style/,
    );
    assert.throws(bad([{ type: "emailButton", attrs: { text: "", target: "sign-in" } }]), /button text/);
    assert.throws(
      bad([{ type: "emailButton", attrs: { text: "Go", target: "url", url: "http://insecure.example" } }]),
      /https/,
    );
    assert.throws(
      bad([{ type: "emailButton", attrs: { text: "Go", target: "elsewhere" } }]),
      /where each button leads/,
    );
    assert.throws(() => cleanDoc("<p>hi</p>"), DocError);
  });

  test("checks refuse unknown merge tags, results and the forbidden words, and keep login links to login emails", () => {
    const base = DEFAULT_TEMPLATES.invitation;
    const withPara = (text: string) => ({ ...base, body: doc(para(text), button("Go", "sign-in")) });
    assert.match(checkTemplate("invitation", withPara("Your {score} is ready")).join(" "), /\{score\} cannot be used/);
    assert.match(
      checkTemplate("invitation", withPara("Dear {client name}")).join(" "),
      /\{client name\} cannot be used/,
    );
    assert.match(
      checkTemplate("invitation", withPara("At {immersion venue}")).join(" "),
      /\{immersion venue\} cannot be used/,
    );
    assert.match(checkTemplate("invitation", { ...base, subject: " " }).join(" "), /Subject cannot be empty/);
    assert.match(checkTemplate("invitation", withPara("Your scores are inside.")).join(" "), /never mention scores/);
    assert.match(checkTemplate("custom", withPara("Before the retreat"), "Note").join(" "), /immersions/);
    assert.match(checkTemplate("custom", withPara("Psychedelic-assisted"), "Note").join(" "), /enhanced/);
    assert.match(checkTemplate("custom", withPara("Hello"), " ").join(" "), /Give the email a name/);
    assert.match(checkTemplate("password_reset", withPara("Hello")).join(" "), /personal link/);
    assert.match(
      checkTemplate("custom", { ...withPara("Hi"), body: doc(para("Hi"), button("Go", "login-link")) }, "x").join(" "),
      /Only the login emails/,
    );
    assert.match(
      checkTemplate("custom", { ...withPara("Hi"), subject: "Hi {first name" }, "x").join(" "),
      /curly bracket/,
    );
  });

  test("an attached file is a link to download it", () => {
    const body = cleanDoc({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Read " },
            {
              type: "text",
              text: "the Summit guide",
              marks: [{ type: "link", attrs: { href: "https://files.example/abc/guide.pdf" } }],
            },
          ],
        },
      ],
    });
    const email = sampleEmail("custom", { subject: "Hi", body }, "https://pinnacle.example");
    assert.match(email.html, /<a href="https:\/\/files\.example\/abc\/guide\.pdf"[^>]*>the Summit guide<\/a>/);
    assert.match(email.text, /Read the Summit guide \(https:\/\/files\.example\/abc\/guide\.pdf\)/);
  });

  test("a reset asked for on the sign-in page greets with Hello", () => {
    const email = renderLoginEmail({
      kind: "password_reset",
      toName: "",
      link: "https://example.org/x",
      validForHours: 1,
    });
    assert.match(email.text, /^Hello,/);
    assert.match(email.text, /Choose a new password: https:\/\/example\.org\/x/);
  });
});

describe("test addresses", () => {
  test("example and test domains are never emailed; real ones are", async () => {
    const { isTestAddress } = await import("./settings.ts");
    for (const a of [
      "avery@example.com",
      "x@mail.example.org",
      "y@EXAMPLE.NET",
      "z@pinnacle.test",
      "q@foo.invalid",
      "w@a.localhost",
    ])
      assert.equal(isTestAddress(a), true, a);
    for (const a of ["mike@pinnaclepsychedelicleaders.com", "someone@gmail.com", "a@example.co.uk", "b@myexample.com"])
      assert.equal(isTestAddress(a), false, a);
  });
});
