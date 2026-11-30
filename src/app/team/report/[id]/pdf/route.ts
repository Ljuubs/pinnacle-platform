// The designed report as a PDF. Same access rules as the report page: the
// database returns only what the signed-in team member may see. With
// ?inline=1 it opens in the browser (the report page shows it this way);
// otherwise it downloads.

import { notFound } from "next/navigation";

import { designReport } from "@/lib/report/designed.ts";
import { renderReportPdf } from "@/lib/report/pdf.tsx";
import { PRE_PROGRAM_TEMPLATE } from "@/lib/report/template.ts";
import { getReport, NotFoundError } from "@/lib/server/assessments.ts";

export async function GET(request: Request, ctx: RouteContext<"/team/report/[id]/pdf">) {
  const { id } = await ctx.params;
  const report = await getReport(id).catch((error) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  if ("notSubmitted" in report || "nothingOpen" in report || report.kind !== "pre") notFound();

  const pdf = await renderReportPdf(designReport(report, PRE_PROGRAM_TEMPLATE));
  const name = `Pinnacle pre-program report - ${report.clientName}.pdf`;
  const ascii = name.replace(/[^A-Za-z0-9 .-]/g, "");
  const inline = new URL(request.url).searchParams.get("inline") === "1";
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      // Reports hold sensitive results: never keep a copy in any shared cache.
      "Cache-Control": "private, no-store",
    },
  });
}
