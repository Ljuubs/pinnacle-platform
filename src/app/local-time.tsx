"use client";

// A date and time in the viewer's own time zone (review item 11), such as
// "19 Nov 2026, 06:00". The server cannot know that zone, so the first
// paint shows UTC (marked as such) and the browser swaps in local time
// straight away.

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function LocalTime({ iso, year = true }: { iso: string; year?: boolean }) {
  const inBrowser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
    ...(inBrowser ? {} : { timeZone: "UTC" }),
  };
  const text = new Intl.DateTimeFormat("en-GB", options).format(new Date(iso));
  return (
    <time dateTime={iso} title={inBrowser ? Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ") : "UTC"}>
      {text}
      {inBrowser ? "" : " UTC"}
    </time>
  );
}
