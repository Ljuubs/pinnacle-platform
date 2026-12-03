// The front door: sends each person to their own home (the team pages, the
// client portal, two-factor login or the sign-in page).

import { redirect } from "next/navigation";
import { Suspense } from "react";

import { getSession, homeFor } from "@/lib/server/session.ts";
import { Loader } from "./loader.tsx";

async function Route(): Promise<null> {
  redirect(homeFor(await getSession()));
}

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center">
      <Suspense fallback={<Loader fullScreen={false} />}>
        <Route />
      </Suspense>
    </main>
  );
}
