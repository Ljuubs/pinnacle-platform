import { Suspense } from "react";

import { getSession } from "@/lib/server/session.ts";

import { signOut } from "../actions.ts";
import { AuthFrame } from "../frame.tsx";

export const metadata = { title: "No access · Pinnacle" };

async function Who() {
  const session = await getSession();
  return session ? <> ({session.email})</> : null;
}

export default function NoAccess() {
  return (
    <AuthFrame title="No access yet">
      <p className="mb-6 text-muted">
        You are signed in
        <Suspense fallback={null}>
          <Who />
        </Suspense>
        , but no access level has been given to this login. Please ask a Pinnacle Admin.
      </p>
      <form action={signOut}>
        <button type="submit" className="link">
          Sign out
        </button>
      </form>
    </AuthFrame>
  );
}
