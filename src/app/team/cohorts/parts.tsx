// Pieces shared by the Cohorts page and a cohort's own page (Mike, 8 Dec
// 2026): the programme's dates as two calendar leaves, a bar for how far
// through it is, the members' initials, and a ring for an assessment.

import type { Phase } from "@/lib/campaigns/phase.ts";

export function initials(name: string) {
  // Words that start with a letter, so "Summit (fake)" or "Jo – Lee" give clean initials.
  const words = name.trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

export const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

export const clientCount = (n: number) => `${n} ${n === 1 ? "client" : "clients"}`;

export function Arrow({ external = false }: { external?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="h-4 w-4 shrink-0">
      <path d={external ? "M8 4H4v12h12v-4M11 3h6v6M17 3l-8 8" : "M4 10h12M11 5l5 5-5 5"} />
    </svg>
  );
}

/** One date as a calendar leaf: the month above, the day large, the year beneath. */
function Leaf({ iso, label }: { iso: string; label: string }) {
  const d = new Date(iso);
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(d);
  return (
    <div className="date-leaf" aria-label={`${label} ${shortDate(iso)}`}>
      <span className="date-leaf-month">{part({ month: "short" })}</span>
      <span className="date-leaf-day">{part({ day: "numeric" })}</span>
      <span className="date-leaf-year">{part({ year: "numeric" })}</span>
    </div>
  );
}

/** The programme's start and end, as two leaves joined by a line. */
export function DateSpan({ startsOn, endsOn }: { startsOn: string; endsOn: string | null }) {
  return (
    <div className="flex items-center gap-3">
      <Leaf iso={startsOn} label="Starts" />
      <span className="date-span-line" aria-hidden />
      {endsOn ? (
        <Leaf iso={endsOn} label="Ends" />
      ) : (
        <div className="date-leaf date-leaf-open">
          <span className="date-leaf-month">Ends</span>
          <span className="date-leaf-day">–</span>
          <span className="date-leaf-year">Open</span>
        </div>
      )}
    </div>
  );
}

/** A label for where the programme is: Under way, Upcoming or Finished. */
export function PhaseTag({ phase }: { phase: Phase }) {
  return (
    <span className={`phase-tag phase-${phase.phase}`}>
      <span className="phase-dot" aria-hidden />
      {phase.name}
    </span>
  );
}

/** How far through the programme today is, as a thin bar, with its label. */
export function Timeline({ phase }: { phase: Phase }) {
  const share = phase.share ?? 0;
  return (
    <div>
      <div className="timeline" aria-hidden>
        <span className="timeline-fill" style={{ width: `${Math.round(share * 1000) / 10}%` }} />
        {phase.phase === "under-way" && phase.share !== null && (
          <span className="timeline-now" style={{ left: `${Math.round(share * 1000) / 10}%` }} />
        )}
      </div>
      <p className="mt-2 text-sm">{phase.detail}</p>
    </div>
  );
}

/** Up to five members' initials, overlapping, then "+3". */
export function Faces({ names, total }: { names: string[]; total: number }) {
  const shown = names.slice(0, 5);
  const more = total - shown.length;
  if (total === 0) return null;
  return (
    <div className="faces" aria-hidden>
      {shown.map((n, i) => (
        <span key={`${n}-${i}`} className="face" title={n}>
          {initials(n)}
        </span>
      ))}
      {more > 0 && <span className="face face-more">+{more}</span>}
    </div>
  );
}

/**
 * A ring filled by the share done, with the count done in the middle, or a
 * tick once everyone has done it. A dashed ring when nothing has been set up.
 */
export function Ring({ done, total, size = 64, empty = false }: { done: number; total: number; size?: number; empty?: boolean }) {
  const stroke = size >= 80 ? 5 : 4;
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  const share = total > 0 ? Math.min(1, done / total) : 0;
  const complete = total > 0 && done >= total;
  const big = size >= 80;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 -rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={1}
          strokeDasharray={empty ? "3 4" : undefined}
          className={empty ? "text-ink/30" : "text-ink/20"}
        />
        {share > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--pinnacle-violet)"
            strokeWidth={stroke}
            strokeDasharray={`${share * length} ${length}`}
            strokeLinecap={share < 1 ? "round" : "butt"}
          />
        )}
      </svg>
      {complete ? (
        <span className={`grid place-items-center rounded-full bg-pinnacle-violet text-white ${big ? "h-11 w-11" : "h-8 w-8"}`}>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={big ? "h-5 w-5" : "h-4 w-4"}>
            <path d="M4.5 10.5l3.5 3.5 7.5-8" />
          </svg>
        </span>
      ) : empty ? null : (
        <span className="text-center leading-none">
          <span className={`font-display ${big ? "text-2xl" : "text-lg"}`}>{done}</span>
          <span className={`block text-muted ${big ? "pt-1 text-[0.6875rem]" : "pt-0.5 text-[0.625rem]"}`}>of {total}</span>
        </span>
      )}
    </div>
  );
}
