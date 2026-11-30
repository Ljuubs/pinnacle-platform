// Tests for the secret key checks. Run with: npm test

import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanSecretKey, describeSecretKey, looksLikePublishableKey, looksLikeSecretKey } from "./secret-key.ts";

// An invented key in the right shape. Not a real key.
const fake = "sb_secret_abcde" + "FGHIJ0123456789-_klmnopqrstuv";

test("a clean key passes through unchanged", () => {
  assert.deepEqual(cleanSecretKey(fake), { key: fake, hadWhitespace: false });
  assert.deepEqual(cleanSecretKey(`  ${fake}\n`), { key: fake, hadWhitespace: false });
});

test("a line break or space inside the key is taken out and noted", () => {
  assert.deepEqual(cleanSecretKey(`${fake.slice(0, 15)}\n${fake.slice(15)}`), { key: fake, hadWhitespace: true });
  assert.deepEqual(cleanSecretKey(`${fake.slice(0, 15)} ${fake.slice(15)}`), { key: fake, hadWhitespace: true });
});

test("the key's shape is checked", () => {
  assert.ok(looksLikeSecretKey(fake));
  assert.ok(!looksLikeSecretKey("netlify-server"));
  assert.ok(!looksLikeSecretKey("sb_publishable_abc"));
  assert.ok(!looksLikeSecretKey(`${fake}•••`));
});

test("the log description never includes more than the first 15 characters", () => {
  const text = describeSecretKey(cleanSecretKey(fake));
  assert.ok(text.includes(fake.slice(0, 15)));
  assert.ok(!text.includes(fake.slice(15, 20)));
  assert.match(text, /^44 characters/);
  assert.match(describeSecretKey(cleanSecretKey(`${fake}•`)), /unexpected characters: 1/);
});

test("the publishable key's shape is checked", () => {
  assert.ok(looksLikePublishableKey("sb_publishable_" + "abcDEF123-_x"));
  assert.ok(!looksLikePublishableKey(fake));
  assert.ok(!looksLikePublishableKey("sb_publishable_"));
});
