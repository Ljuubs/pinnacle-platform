// Where a cohort is in its programme, from its dates: upcoming, under way or
// finished, how far through it is, and a short label. Pure functions, no
// database, so they are tested directly.

import { today } from "./status.ts";

export type PhaseName = "upcoming" | "under-way" | "finished";

export interface Phase {
  phase: PhaseName;
  /** "Upcoming", "Under way" or "Finished". */
  name: string;
  /** How far through the programme today is, 0 to 1 (null while open-ended). */
  share: number | null;
  /** E.g. "Starts in 12 days", "Week 3 of 21", "Ended 29 May 2027". */
  detail: string;
}

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

function inTime(n: number): string {
  if (n === 1) return "Starts tomorrow";
  if (n < 14) return `Starts in ${n} days`;
  if (n < 63) return `Starts in ${Math.round(n / 7)} weeks`;
  return `Starts in ${Math.round(n / 30.44)} months`;
}

/** The phase of a programme running from startsOn to endsOn (both inclusive; endsOn may be open). */
export function phaseOf(startsOn: string, endsOn: string | null, now: Date = new Date()): Phase {
  const d = today(now);
  if (d < startsOn) return { phase: "upcoming", name: "Upcoming", share: 0, detail: inTime(days(d, startsOn)) };
  if (endsOn && d > endsOn) return { phase: "finished", name: "Finished", share: 1, detail: `Ended ${shortDate(endsOn)}` };
  const week = Math.floor(days(startsOn, d) / 7) + 1;
  if (!endsOn) return { phase: "under-way", name: "Under way", share: null, detail: `Week ${week}` };
  const length = days(startsOn, endsOn) + 1;
  const weeks = Math.max(1, Math.ceil(length / 7));
  return {
    phase: "under-way",
    name: "Under way",
    share: Math.min(1, (days(startsOn, d) + 1) / length),
    detail: `Week ${Math.min(week, weeks)} of ${weeks}`,
  };
}

/** The order cohorts are grouped in on the Cohorts page. */
export const PHASE_ORDER: PhaseName[] = ["under-way", "upcoming", "finished"];
