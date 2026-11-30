// A shared password in front of the demo pages, until real logins exist
// (build step 3). Server only.
//
// Why: the demo pages show Pinnacle's narratives and let anyone who can reach
// them write to the database. The site address is public, so without this
// anyone could read the narrative library by taking the survey.
//
// How: the password is the DEMO_PASSWORD setting in Netlify. Entering it sets
// a cookie holding a fingerprint (a one-way hash) of the password, never the
// password itself. Every demo page and every form action checks the cookie,
// so the check cannot be skipped by calling an action directly. If
// DEMO_PASSWORD is not set, the demo is closed to everyone.

import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const COOKIE = "pinnacle_demo";
const MIN_LENGTH = 16;

function password(): string | undefined {
  const value = process.env.DEMO_PASSWORD;
  return value && value.length >= MIN_LENGTH ? value : undefined;
}

function fingerprint(value: string): Buffer {
  return createHash("sha256").update(`pinnacle-demo-v1:${value}`).digest();
}

function matches(given: string, expected: string): boolean {
  // Compares fingerprints in constant time, so timing reveals nothing.
  return timingSafeEqual(fingerprint(given), fingerprint(expected));
}

export function demoIsOpen(): boolean {
  return password() !== undefined;
}

export async function hasDemoAccess(): Promise<boolean> {
  // Read the cookie first: that marks every caller as per-request, so a page
  // can never be built ahead of time with the answer baked in.
  const cookie = (await cookies()).get(COOKIE)?.value;
  const expected = password();
  if (!expected) return false;
  if (!cookie || !/^[0-9a-f]{64}$/.test(cookie)) return false;
  return timingSafeEqual(Buffer.from(cookie, "hex"), fingerprint(expected));
}

/** Call first in every demo page and action. Sends visitors without access to the sign-in page. */
export async function requireDemoAccess(): Promise<void> {
  if (!(await hasDemoAccess())) redirect("/demo/sign-in");
}

/** Checks a password and, if right, remembers it for 12 hours on this browser. */
export async function signInToDemo(given: string): Promise<boolean> {
  const expected = password();
  if (!expected || !matches(given, expected)) {
    // A short pause on every wrong guess slows down anyone guessing.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return false;
  }
  (await cookies()).set(COOKIE, fingerprint(expected).toString("hex"), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/demo",
    maxAge: 60 * 60 * 12,
  });
  return true;
}

export async function signOutOfDemo(): Promise<void> {
  (await cookies()).delete({ name: COOKIE, path: "/demo" });
}
