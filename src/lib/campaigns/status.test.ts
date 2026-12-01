import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { parseDate, resumeAt, stageOf, tally } from "./status.ts";

const now = new Date("2027-01-12T10:00:00Z");

describe("assessment status", () => {
  test("not started, in progress and submitted", () => {
    assert.deepEqual(stageOf({ completedAt: null, answered: 0, total: 70, lastSavedAt: null }, null, now), {
      stage: "not-started",
      label: "Not started",
      overdue: false,
    });
    assert.equal(stageOf({ completedAt: null, answered: 32, total: 70, lastSavedAt: "2027-01-10T09:00:00Z" }, null, now).label, "In progress: 32 of 70 answered");
    assert.equal(stageOf({ completedAt: "2027-01-03T18:30:00Z", answered: 70, total: 70, lastSavedAt: null }, null, now).label, "Submitted 3 January 2027");
  });

  test("overdue only after the due date has passed, and never once submitted", () => {
    const open = { completedAt: null, answered: 5, total: 70, lastSavedAt: null };
    assert.equal(stageOf(open, "2027-01-12", now).overdue, false, "due today is not overdue");
    assert.equal(stageOf(open, "2027-01-11", now).overdue, true);
    assert.equal(stageOf({ ...open, completedAt: "2027-01-13T00:00:00Z" }, "2027-01-11", now).overdue, false);
  });

  test("tally counts each stage", () => {
    const s = (answered: number, completedAt: string | null = null) => stageOf({ completedAt, answered, total: 70, lastSavedAt: null });
    assert.deepEqual(tally([s(0), s(3), s(70, "2027-01-01T00:00:00Z"), s(0)]), { sent: 4, notStarted: 2, inProgress: 1, submitted: 1 });
  });

  test("resume opens at the first unanswered statement", () => {
    assert.equal(resumeAt(["q01", "q02", "q03"], { q01: 4, q03: 2 }), "q02");
    assert.equal(resumeAt(["q01", "q02"], {}), "q01");
    assert.equal(resumeAt(["q01", "q02"], { q01: 1, q02: 5 }), "q01");
    assert.equal(resumeAt([], {}), null);
  });

  test("dates typed into forms", () => {
    assert.equal(parseDate(" 2027-01-18 "), "2027-01-18");
    assert.equal(parseDate(""), null);
    assert.throws(() => parseDate("2027-02-30"), RangeError);
    assert.throws(() => parseDate("18/01/2027"), RangeError);
  });
});
