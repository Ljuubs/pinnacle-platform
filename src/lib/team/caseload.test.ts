import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { cardStage, notesPage, stageLine, stepsDone, type AssessmentState } from "./caseload.ts";

const a = (over: Partial<AssessmentState>): AssessmentState => ({
  kind: "pre",
  stage: "not-started",
  overdue: false,
  answered: 0,
  total: 70,
  submitted: false,
  releasedAt: null,
  ...over,
});

describe("a client's place in the programme", () => {
  test("steps are counted in order, from joining to the post-program report", () => {
    assert.equal(stepsDone(null, null), 1);
    assert.equal(stepsDone(a({}), null), 2);
    assert.equal(stepsDone(a({ submitted: true, stage: "submitted" }), null), 3);
    assert.equal(stepsDone(a({ submitted: true, releasedAt: "2026-12-01" }), null), 4);
    const pre = a({ submitted: true, releasedAt: "2026-12-01" });
    assert.equal(stepsDone(pre, a({ kind: "post" })), 5);
    assert.equal(stepsDone(pre, a({ kind: "post", submitted: true, releasedAt: "2027-06-01" })), 7);
    // A later step without the one before it does not count.
    assert.equal(stepsDone(a({ submitted: true }), a({ kind: "post" })), 3);
  });

  test("the card's label follows the latest assessment", () => {
    assert.equal(cardStage(null), "not-sent");
    assert.equal(cardStage(a({})), "sent");
    assert.equal(cardStage(a({ stage: "in-progress", answered: 12 })), "in-progress");
    assert.equal(cardStage(a({ stage: "in-progress", answered: 12, overdue: true })), "overdue");
    assert.equal(cardStage(a({ submitted: true, stage: "submitted" })), "submitted");
    assert.equal(cardStage(a({ submitted: true, releasedAt: "2026-12-01" })), "released");
    assert.equal(stageLine(a({ kind: "post", stage: "in-progress", answered: 32 })), "Post-program: 32 of 70 answered");
    assert.equal(stageLine(a({ submitted: true })), "Pre-program submitted, report to release");
  });
});

describe("the notes library", () => {
  const notes = Array.from({ length: 13 }, (_, i) => ({
    subject: `Session ${13 - i}`,
    body: i === 4 ? "We talked about delegation." : "Notes.",
    authorName: i % 3 === 0 ? "Sasha Quinn" : "Morgan Ellis",
    authorId: i % 3 === 0 ? "sasha" : "morgan",
  }));

  test("six to a page, newest first as given, and the page is kept in range", () => {
    const first = notesPage(notes, "", null, 0);
    assert.equal(first.pages, 3);
    assert.deepEqual(first.slice.map((n) => n.subject), ["Session 13", "Session 12", "Session 11", "Session 10", "Session 9", "Session 8"]);
    assert.deepEqual(notesPage(notes, "", null, 2).slice.map((n) => n.subject), ["Session 1"]);
    assert.equal(notesPage(notes, "", null, 9).page, 2);
    assert.equal(notesPage(notes, "", null, -1).page, 0);
  });

  test("search reads subjects, notes and authors; the author filter narrows it", () => {
    assert.deepEqual(notesPage(notes, "DELEGATION", null, 0).shown.map((n) => n.subject), ["Session 9"]);
    assert.equal(notesPage(notes, "sasha", null, 0).shown.length, 5);
    assert.equal(notesPage(notes, "", "sasha", 0).shown.length, 5);
    assert.deepEqual(notesPage(notes, "session 1", "morgan", 0).shown.map((n) => n.subject), ["Session 12", "Session 11"]);
    const none = notesPage(notes, "nothing like this", null, 0);
    assert.equal(none.shown.length, 0);
    assert.equal(none.pages, 1);
  });
});
