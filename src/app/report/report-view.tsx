// The designed report on screen, following Pinnacle's v5.5 report design:
// a cover, the introduction, one opening page per section (with its overview
// chart), the domain pages, the summary and the answers appendix. All
// positions come from src/lib/report/charts.ts, shared with the PDF.

import Image from "next/image";

import { radarGeometry, ringArc, scoreLabel } from "@/lib/report/charts.ts";
import type { DesignedDomain, DesignedReport, DesignedSection } from "@/lib/report/designed.ts";
import type { Block } from "@/lib/report/template.ts";

import { longDate } from "../format.ts";

type Tone = "gray" | "black" | "white";

const PAGE: Record<Tone, string> = {
  gray: "bg-pinnacle-gray-blue text-pinnacle-light",
  black: "bg-pinnacle-black text-pinnacle-light border border-pinnacle-gray-blue/30",
  white: "bg-white text-pinnacle-black",
};

/** Psychological Health pages are white with a violet edge in the design; the others are gray. */
const toneOf = (s: DesignedSection): Tone => (s.id === "psychological-health" ? "white" : "gray");

function Page({ tone, children, edge = false }: { tone: Tone; children: React.ReactNode; edge?: boolean }) {
  return (
    <section
      className={`relative mb-6 overflow-hidden px-6 py-10 sm:px-14 sm:py-14 print:break-after-page ${PAGE[tone]} ${
        edge ? "border-l-[10px] border-l-pinnacle-violet" : ""
      }`}
    >
      {children}
    </section>
  );
}

const Heading = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-6 font-display text-3xl font-light tracking-tight sm:text-4xl">{children}</h2>
);

function Blocks({ blocks, className = "" }: { blocks: Block[]; className?: string }) {
  return (
    <div className={`flex flex-col gap-3 text-sm leading-relaxed ${className}`}>
      {blocks.map((b, i) =>
        typeof b === "string" ? (
          <p key={i}>{b}</p>
        ) : (
          <ul key={i} className="ml-5 list-disc">
            {b.list.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

// ---- Charts ----------------------------------------------------------------

function Legend() {
  return (
    <p className="mb-4 flex items-center gap-2 text-xs">
      <span className="inline-block h-2.5 w-2.5 rounded-full bg-pinnacle-black" />
      Pre-program score
    </p>
  );
}

function Radar({ axes, tone }: { axes: { name: string; score: number }[]; tone: Tone }) {
  const g = radarGeometry(
    axes.map((a) => a.score),
    { x: 320, y: 190 },
    130,
    18,
  );
  const spoke = tone === "white" ? "#616b84" : "#eef5fd";
  return (
    <svg viewBox="0 0 640 380" className="mx-auto w-full max-w-2xl" role="img" aria-label="Radar chart of domain scores">
      {g.axes.map((a, i) => (
        <line key={i} x1={g.centre.x} y1={g.centre.y} x2={a.end.x} y2={a.end.y} stroke={spoke} strokeOpacity={0.45} />
      ))}
      <polygon points={g.axes.map((a) => `${a.end.x},${a.end.y}`).join(" ")} fill="none" stroke={spoke} strokeOpacity={0.2} />
      <polygon points={g.polygon} fill="#000" fillOpacity={0.08} stroke="#000" strokeWidth={2} strokeLinejoin="round" />
      {g.points.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={4} fill="#000" />
      ))}
      {g.axes.map((a, i) => (
        <text
          key={`t${i}`}
          x={a.label.x}
          y={a.label.y}
          textAnchor={a.anchor}
          dominantBaseline="middle"
          fontSize={15}
          fill="currentColor"
        >
          {axes[i].name}
        </text>
      ))}
    </svg>
  );
}

function PositionBar({ score, tone }: { score: number; tone: Tone }) {
  const track = tone === "white" ? "bg-pinnacle-gray-blue/30" : "bg-pinnacle-light/25";
  return (
    <div className="pt-6 pb-1">
      <div className={`relative h-1.5 rounded-full ${track}`}>
        <div className="absolute -top-6 -translate-x-1/2 text-xs" style={{ left: `${Math.min(Math.max(score, 3), 97)}%` }}>
          {scoreLabel(score)}
        </div>
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-pinnacle-black ring-2 ring-white/70"
          style={{ left: `${score}%` }}
        />
      </div>
      <div className="mt-1.5 flex justify-between text-[10px] opacity-70">
        <span>0%</span>
        <span>100%</span>
      </div>
    </div>
  );
}

function Ring({ score }: { score: number }) {
  const c = { x: 100, y: 100 };
  return (
    <svg viewBox="0 0 200 200" className="h-48 w-48 shrink-0" role="img" aria-label={`Score ${scoreLabel(score)}`}>
      <circle cx={c.x} cy={c.y} r={80} fill="none" stroke="#eef5fd" strokeOpacity={0.25} strokeWidth={10} />
      <path d={ringArc(score, c, 80)} fill="none" stroke="#000" strokeWidth={10} strokeLinecap="round" />
      <text x={c.x} y={c.y} textAnchor="middle" dominantBaseline="central" fontSize={34} fill="currentColor" className="font-display">
        {scoreLabel(score)}
      </text>
    </svg>
  );
}

// ---- Pages -----------------------------------------------------------------

function DomainBlock({ d, tone, twoEnded }: { d: DesignedDomain; tone: Tone; twoEnded: boolean }) {
  return (
    <article className="break-inside-avoid">
      <h3 className="font-display text-xl font-light">{d.name}</h3>
      <PositionBar score={d.displayScore} tone={tone} />
      {twoEnded && (
        <div className="mb-2 flex justify-between gap-8 text-xs opacity-85">
          <p className="max-w-[45%]">{d.low}</p>
          <p className="max-w-[45%] text-right">{d.high}</p>
        </div>
      )}
      <p className="mt-3 text-sm leading-relaxed">{d.narrative}</p>
    </article>
  );
}

function SectionPages({ s }: { s: DesignedSection }) {
  const tone = toneOf(s);
  const edge = tone === "white";
  if (s.style === "ring") {
    const d = s.domains[0];
    return (
      <Page tone={tone}>
        <Heading>{s.name}</Heading>
        <div className="flex flex-col gap-8 md:flex-row md:items-start">
          <Blocks blocks={s.intro} className="flex-1" />
          <div className="flex flex-col items-center gap-2">
            <Ring score={d.displayScore} />
            <Legend />
          </div>
        </div>
        <p className="mt-8 text-sm leading-relaxed">{d.narrative}</p>
      </Page>
    );
  }
  return (
    <>
      <Page tone={tone} edge={edge}>
        <Heading>{s.name}</Heading>
        <Blocks blocks={s.intro} className="mb-8 max-w-3xl" />
        {s.style === "radar-and-bars" && (
          <>
            <div className="mb-8 grid gap-x-10 gap-y-4 text-sm sm:grid-cols-2">
              {s.domains.map((d) => (
                <div key={d.id}>
                  <h3 className="font-medium">{d.name}</h3>
                  <p className="text-xs leading-relaxed opacity-90">{d.description}</p>
                </div>
              ))}
            </div>
            <Legend />
            <Radar axes={s.radar!} tone={tone} />
          </>
        )}
        {s.style === "two-ended-bars" && (
          <>
            <Legend />
            <div className="flex flex-col gap-10">
              {s.domains.map((d) => (
                <DomainBlock key={d.id} d={d} tone={tone} twoEnded />
              ))}
            </div>
          </>
        )}
      </Page>
      {s.style === "radar-and-bars" && (
        <Page tone={tone} edge={edge}>
          <Heading>{s.name}</Heading>
          <Legend />
          <div className="flex flex-col gap-10">
            {s.domains.map((d) => (
              <DomainBlock key={d.id} d={d} tone={tone} twoEnded={false} />
            ))}
          </div>
        </Page>
      )}
    </>
  );
}

export function ReportView({ report }: { report: DesignedReport }) {
  const year = new Date(report.date).getUTCFullYear();
  return (
    <div className="mx-auto w-full max-w-4xl">
      <Page tone="gray">
        <Image src="/brand/pinnacle-logo-white.png" alt="Pinnacle" width={1200} height={215} className="mb-24 h-7 w-auto sm:h-8" priority />
        <p className="mb-3 text-sm uppercase tracking-[0.3em] opacity-80">{report.programme}</p>
        <h1 className="mb-8 font-display text-4xl font-light tracking-tight sm:text-6xl">{report.title}</h1>
        <dl className="grid max-w-sm grid-cols-[5rem_1fr] gap-y-1 text-sm">
          <dt className="opacity-80">Name</dt>
          <dd>{report.clientName}</dd>
          <dt className="opacity-80">Date</dt>
          <dd>{longDate(report.date)}</dd>
        </dl>
        <p className="mt-24 text-[10px] opacity-80">
          {report.confidentiality} Copyright {year} Pinnacle.
        </p>
      </Page>

      <Page tone="black">
        <Heading>{report.introduction.heading}</Heading>
        <Blocks blocks={report.introduction.paragraphs} className="mb-10 md:columns-2 md:gap-10 md:block [&>*]:mb-3" />
        <h2 className="mb-4 font-display text-2xl font-light">{report.howToRead.heading}</h2>
        <Blocks blocks={report.howToRead.paragraphs} className="md:columns-2 md:gap-10 md:block [&>*]:mb-3" />
      </Page>

      {report.sections.map((s) => (
        <SectionPages key={s.id} s={s} />
      ))}

      <Page tone="black">
        <Heading>Summary</Heading>
        <h3 className="mb-4 font-display text-xl font-light">{report.summary.heading}</h3>
        <Blocks blocks={report.summary.paragraphs} className="md:columns-2 md:gap-10 md:block [&>*]:mb-3" />
      </Page>

      <Page tone="white">
        <Heading>Appendix: your answers</Heading>
        <p className="mb-4 text-xs text-pinnacle-gray-blue">1 = strongly disagree, 5 = strongly agree.</p>
        <table className="w-full text-left text-xs">
          <thead className="text-pinnacle-gray-blue">
            <tr>
              <th className="py-2 pr-3 font-normal">#</th>
              <th className="py-2 pr-3 font-normal">Statement</th>
              <th className="py-2 font-normal">Answer</th>
            </tr>
          </thead>
          <tbody>
            {report.appendix.map((item, i) => (
              <tr key={item.code} className="border-t border-pinnacle-gray-blue/20 align-top">
                <td className="py-1.5 pr-3 text-pinnacle-gray-blue">{i + 1}</td>
                <td className="py-1.5 pr-3">
                  {item.text}
                  <span className="block text-[10px] text-pinnacle-gray-blue">{item.domain}</span>
                </td>
                <td className="py-1.5">{item.answer}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Page>

      <Page tone="gray">
        <div className="flex min-h-48 flex-col justify-end">
          <Image src="/brand/pinnacle-logo-white.png" alt="Pinnacle" width={1200} height={215} className="mb-4 h-7 w-auto self-start" />
          <p className="text-[10px] opacity-80">
            {report.confidentiality} Copyright {year} Pinnacle.
          </p>
        </div>
      </Page>
    </div>
  );
}
