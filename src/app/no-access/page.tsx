import { Suspense } from "react";

import { getSession } from "@/lib/server/session.ts";

import { signOut } from "../actions.ts";

export const metadata = { title: "No access · Pinnacle" };

async function Who() {
  const session = await getSession();
  return session ? <> ({session.email})</> : null;
}

export default function NoAccess() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-5 py-16">
      <h1 className="mb-4 text-3xl font-light">No access yet</h1>
      <p className="mb-6 text-pinnacle-gray-blue">
        You are signed in
        <Suspense fallback={null}>
          <Who />
        </Suspense>
        , but no access level has been given to this login. Please ask a Pinnacle Admin.
      </p>
      <form action={signOut}>
        <button type="submit" className="underline underline-offset-4">
          Sign out
        </button>
      </form>
    </main>
  );
}
