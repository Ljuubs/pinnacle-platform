import assert from "node:assert/strict";
import { test } from "node:test";

import { phaseOf } from "./phase.ts";

const at = (d: string) => new Date(`${d}T12:00:00Z`);

test("a cohort that has not started is upcoming, counted in days, weeks or months", () => {
  assert.deepEqual(phaseOf("2027-01-01", "2027-05-29", at("2026-12-31")), {
    phase: "upcoming",
    name: "Upcoming",
    share: 0,
    detail: "Starts tomorrow",
  });
  assert.equal(phaseOf("2027-01-01", null, at("2026-12-22")).detail, "Starts in 10 days");
  assert.equal(phaseOf("2027-01-01", null, at("2026-12-08")).detail, "Starts in 3 weeks");
  assert.equal(phaseOf("2027-06-01", null, at("2026-12-08")).detail, "Starts in 6 months");
});

test("a cohort is under way from its first day to its last, by week", () => {
  const first = phaseOf("2027-01-01", "2027-01-14", at("2027-01-01"));
  assert.equal(first.phase, "under-way");
  assert.equal(first.detail, "Week 1 of 2");
  const last = phaseOf("2027-01-01", "2027-01-14", at("2027-01-14"));
  assert.equal(last.phase, "under-way");
  assert.equal(last.detail, "Week 2 of 2");
  assert.equal(last.share, 1);
  assert.equal(phaseOf("2027-01-01", "2027-01-14", at("2027-01-07")).share, 0.5);
});

test("an open-ended cohort counts weeks without an end", () => {
  const p = phaseOf("2026-11-01", null, at("2026-12-08"));
  assert.equal(p.phase, "under-way");
  assert.equal(p.share, null);
  assert.equal(p.detail, "Week 6");
});

test("a cohort past its last day is finished", () => {
  assert.deepEqual(phaseOf("2026-01-01", "2026-05-29", at("2026-05-30")), {
    phase: "finished",
    name: "Finished",
    share: 1,
    detail: "Ended 29 May 2026",
  });
});
