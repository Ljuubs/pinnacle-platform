// A released report: the frozen PDF made when it was released. For the
// client it belongs to (while it is not withdrawn), Admins and the client's
// coaches; the database refuses everyone else, who get "not found".

import { notFound } from "next/navigation";

import { NotFoundError } from "@/lib/server/assessments.ts";
import { releasedPdf } from "@/lib/server/releases.ts";
import { getSession, homeFor } from "@/lib/server/session.ts";

export async function GET(request: Request, ctx: RouteContext<"/released/[id]">) {
  const { id } = await ctx.params;
  const session = await getSession();
  const home = homeFor(session);
  if (home !== "/portal" && !home.startsWith("/team")) notFound();
  const { pdf, kind } = await releasedPdf(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const name = `Pinnacle ${kind === "pre" ? "pre-program" : "post-program"} report.pdf`;
  const download = new URL(request.url).searchParams.get("download") === "1";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      // Reports hold sensitive results: never keep a copy in any shared cache.
      "Cache-Control": "private, no-store",
    },
  });
}
