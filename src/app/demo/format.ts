// Small display helpers for the demo pages.

export const kindLabel = (kind: "pre" | "post") => (kind === "pre" ? "Pre-program" : "Post-program");

/** A date such as 30 November 2026, in British style. */
export function longDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(iso));
}
