// Runs before every page request (Next.js "proxy", formerly "middleware").
//
// Two jobs:
//  1. Keep the login fresh. Supabase login tokens last an hour; this swaps
//     an expiring one for a new one and hands it to the page and the browser.
//  2. Sign out idle sessions. If nobody has used the session for a while it
//     is ended, so a computer left unattended does not stay signed in:
//     30 minutes for a session that has passed two-factor login (the team),
//     2 hours otherwise (clients; answers autosave since build step 5, and
//     Mike chose on 1 Dec 2026 to keep 2 hours for clients).

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { looksLikePublishableKey } from "./lib/settings/secret-key.ts";

const LAST_SEEN = "pinnacle_last_seen";
const IDLE_LIMIT_TEAM_MS = 30 * 60 * 1000;
const IDLE_LIMIT_OTHER_MS = 2 * 60 * 60 * 1000;

export async function proxy(request: NextRequest) {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.replace(/\s+/g, "");
  // Without the settings there is no login to refresh; the pages explain what is missing.
  if (!url || !key || !looksLikePublishableKey(key)) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        // Stop shared caches from keeping a response that carries a login.
        for (const [header, value] of Object.entries(headers ?? {})) response.headers.set(header, value);
      },
    },
  });

  // Verifies the token and refreshes it if it is close to expiring.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) {
    response.cookies.delete(LAST_SEEN);
    return response;
  }

  const now = Date.now();
  const lastSeen = Number(request.cookies.get(LAST_SEEN)?.value);
  const limit = claims.aal === "aal2" ? IDLE_LIMIT_TEAM_MS : IDLE_LIMIT_OTHER_MS;
  if (Number.isFinite(lastSeen) && lastSeen > 0 && now - lastSeen > limit) {
    await supabase.auth.signOut({ scope: "local" });
    const signIn = NextResponse.redirect(new URL("/sign-in?idle=1", request.url));
    for (const cookie of response.cookies.getAll()) signIn.cookies.set(cookie);
    signIn.cookies.delete(LAST_SEEN);
    signIn.headers.set("cache-control", "private, no-store");
    return signIn;
  }

  response.cookies.set(LAST_SEEN, String(now), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
  return response;
}

export const config = {
  // Every page, but not the files that make them up (scripts, styles, images).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
