import assert from "node:assert/strict";
import { test } from "node:test";

import { ContentError, cleanDomainName, cleanNarrative, cleanQuestion, cleanVersionLabel, databaseMessage, nextVersionLabel, rangeLabel } from "./builder.ts";

test("questions are trimmed to one line and must have wording within the limit", () => {
  assert.equal(cleanQuestion("  I listen\n closely  "), "I listen closely");
  assert.throws(() => cleanQuestion("   "), ContentError);
  assert.throws(() => cleanQuestion("x".repeat(401)), /at most 400/);
});

test("narratives become one paragraph, as every narrative in the library is", () => {
  assert.equal(cleanNarrative("  First  line. \r\n\r\nSecond.  "), "First line. Second.");
  assert.throws(() => cleanNarrative("\n \n"), /cannot be blank/);
  assert.throws(() => cleanNarrative("x".repeat(4001)), /at most 4000/);
});

test("domain names and version labels are checked", () => {
  assert.equal(cleanDomainName("  Self  Mastery "), "Self Mastery");
  assert.throws(() => cleanDomainName("x".repeat(41)), /chart labels/);
  assert.equal(cleanVersionLabel(" 17.1 "), "17.1");
  assert.throws(() => cleanVersionLabel("<b>"), /version label/);
  assert.throws(() => cleanVersionLabel(""), /version label/);
});

test("the next library version is suggested", () => {
  assert.equal(nextVersionLabel(["17.0"], "17.0"), "17.1");
  assert.equal(nextVersionLabel(["17.0", "17.1"], "17.0"), "17.2");
  assert.equal(nextVersionLabel(["17.9"], "17.9"), "17.10");
  assert.equal(nextVersionLabel(["draft"], "draft"), "draft (new)");
});

test("score ranges are labelled as the locked decision states them", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map((r) => rangeLabel(r as 1 | 2 | 3 | 4 | 5)), [
    "20 or less",
    "Above 20 up to 40",
    "Above 40 up to 60",
    "Above 60 up to 80",
    "Above 80",
  ]);
});

test("only our own rules' messages are shown to the person; anything else stays a fault", () => {
  assert.match(databaseMessage("Question set X version 2 cannot be used yet: these domains have no questions: Openness.")!, /Openness/);
  assert.equal(databaseMessage('duplicate key value violates unique constraint "domains_name_key"'), "Another domain already has that name.");
  assert.equal(databaseMessage("connection reset"), null);
});
