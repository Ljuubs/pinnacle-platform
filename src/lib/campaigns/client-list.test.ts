import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { countSteps, inView, STEP_ORDER, stepOf, type StepInput } from "./client-list.ts";

const base: StepInput = { stage: "not-started", answered: 0, total: 70, overdue: false, releasedAt: null };

describe("a client's step on the Clients page", () => {
  test("each assessment moves from not sent to report released", () => {
    assert.deepEqual(stepOf(null), { step: "not-sent", text: "Not sent", overdue: false });
    assert.equal(stepOf(base).text, "Sent, not started");
    assert.equal(stepOf({ ...base, stage: "in-progress", answered: 32 }).text, "32 of 70 answered");
    assert.equal(stepOf({ ...base, stage: "submitted", answered: 70 }).text, "Report to release");
    assert.equal(stepOf({ ...base, stage: "submitted", answered: 70, releasedAt: "2026-12-08T10:00:00Z" }).text, "Report released");
    assert.deepEqual(
      [null, base, { ...base, stage: "in-progress" as const }, { ...base, stage: "submitted" as const }].map((a) => stepOf(a).step),
      STEP_ORDER.slice(0, 4),
    );
  });

  test("past due date shows only while the assessment is open", () => {
    assert.deepEqual(stepOf({ ...base, overdue: true }), { step: "sent", text: "Not started, past due date", overdue: true });
    assert.equal(stepOf({ ...base, stage: "in-progress", answered: 32, overdue: true }).text, "32 of 70, past due date");
    assert.equal(stepOf({ ...base, stage: "in-progress", overdue: true }).overdue, true);
    assert.equal(stepOf({ ...base, stage: "submitted", overdue: true }).overdue, false);
  });

  test("quick filters and counts", () => {
    const notSent = stepOf(null);
    const open = stepOf({ ...base, overdue: true });
    const toRelease = stepOf({ ...base, stage: "submitted" });
    const released = stepOf({ ...base, stage: "submitted", releasedAt: "2026-12-08" });
    assert.equal(inView("all", notSent, notSent), true);
    assert.equal(inView("not-sent", notSent, notSent), true);
    assert.equal(inView("not-sent", released, notSent), false);
    assert.equal(inView("to-release", released, toRelease), true);
    assert.equal(inView("to-release", released, open), false);
    assert.equal(inView("answering", released, open), true);
    assert.deepEqual(
      countSteps([
        { pre: released, post: toRelease },
        { pre: open, post: notSent },
        { pre: notSent, post: notSent },
      ]),
      { awaiting: 1, toRelease: 1, overdue: 1 },
    );
  });
});
