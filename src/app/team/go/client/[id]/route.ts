// A link to a client that suits whoever opens it: emails about a client lead
// here, and an Admin lands on the client's page while a coach lands on their
// own view of the client. Access is still checked by each page (and the
// database); this only chooses the page.

import { notFound, redirect } from "next/navigation";

import { requireTeam } from "@/lib/server/session.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function GET(_request: Request, ctx: RouteContext<"/team/go/client/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) notFound();
  const session = await requireTeam();
  redirect(session.role === "admin" ? `/team/clients/${id}` : `/team/dashboard/clients/${id}`);
}
