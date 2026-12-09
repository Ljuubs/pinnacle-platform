// Who is signed in, and where they belong. Server only.
//
// The login token is checked (its signature verified) on every call, never
// just read from the cookie, because anyone can write a cookie. The pages use
// these checks to send people to the right place; the database's own access
// rules are what actually protect the data, so a missed check here could
// show an empty page but never someone else's data.

import "server-only";

import { redirect } from "next/navigation";

import { userDatabase } from "./supabase.ts";

export type Role = "admin" | "coach" | "client";

export interface Session {
  userId: string;
  email: string;
  /** Null for a login no Admin has given an access level. */
  role: Role | null;
  displayName: string | null;
  clientId: string | null;
  /** True once two-factor login has been passed in this session. */
  twoFactorPassed: boolean;
  /** True if this login has an authenticator app set up. */
  twoFactorSetUp: boolean;
}

/** The signed-in person, or null if nobody is signed in. */
export async function getSession(): Promise<Session | null> {
  const db = await userDatabase();
  const { data, error } = await db.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const claims = data.claims;
  const [profile, factors, current] = await Promise.all([
    db.from("app_users").select("role, display_name, client_id").eq("user_id", claims.sub).maybeSingle(),
    db.auth.mfa.listFactors(),
    db.rpc("session_is_current"),
  ]);
  if (profile.error) throw new Error(`Could not load the access level: ${profile.error.message}`);
  // An Admin ended this session (access removed, two-factor reset): the
  // token has not run out yet, but the database no longer honours it.
  if (current.error) throw new Error(`Could not check the session: ${current.error.message}`);
  if (current.data !== true) return null;
  return {
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    role: (profile.data?.role as Role | undefined) ?? null,
    displayName: profile.data?.display_name ?? null,
    clientId: profile.data?.client_id ?? null,
    twoFactorPassed: claims.aal === "aal2",
    twoFactorSetUp: (factors.data?.totp ?? []).some((f) => f.status === "verified"),
  };
}

/** Where this person should be right now. */
export function homeFor(session: Session | null): string {
  if (!session) return "/sign-in";
  if (!session.role) return "/no-access";
  const needsTwoFactor = session.role === "admin" || session.role === "coach" || session.twoFactorSetUp;
  if (needsTwoFactor && !session.twoFactorPassed) return "/two-factor";
  // Coaches and therapists land on their own dashboard (Mike, 8 Dec 2026).
  return session.role === "client" ? "/portal" : session.role === "coach" ? "/team/dashboard" : "/team";
}

/** The signed-in person, ready to use the pages for one of these roles; anyone else is sent where they belong. */
export async function requireRole(...roles: Role[]): Promise<Session & { role: Role }> {
  const session = await getSession();
  const home = homeFor(session);
  if (!session?.role || !roles.includes(session.role) || home === "/two-factor") redirect(home);
  return session as Session & { role: Role };
}

export const requireTeam = () => requireRole("admin", "coach");
export const requireAdmin = () => requireRole("admin");
export const requireClient = () => requireRole("client");
