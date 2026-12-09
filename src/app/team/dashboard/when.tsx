"use client";

// When something happened, short and in the viewer's own time zone: "Today,
// 14:14", "Yesterday, 09:40", "6 Dec", or "6 Dec 2025" for another year. The
// server cannot know the zone, so the first paint shows UTC and the browser
// swaps in local time straight away (as LocalTime does).

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function When({ iso, time = true }: { iso: string; time?: boolean }) {
  const inBrowser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const zone = inBrowser ? {} : { timeZone: "UTC" };
  const at = new Date(iso);
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { ...zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const now = new Date();
  const yesterday = new Date(now.getTime() - 86_400_000);
  const clock = new Intl.DateTimeFormat("en-GB", { ...zone, hour: "2-digit", minute: "2-digit" }).format(at);
  let text: string;
  if (day(at) === day(now)) text = time ? `Today, ${clock}` : "Today";
  else if (day(at) === day(yesterday)) text = time ? `Yesterday, ${clock}` : "Yesterday";
  else
    text = new Intl.DateTimeFormat("en-GB", {
      ...zone,
      day: "numeric",
      month: "short",
      ...(day(at).slice(0, 4) === day(now).slice(0, 4) ? {} : { year: "numeric" }),
    }).format(at);
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}

/** A full date and time, for a note opened to be read. */
export function FullWhen({ iso }: { iso: string }) {
  const inBrowser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const text = new Intl.DateTimeFormat("en-GB", {
    ...(inBrowser ? {} : { timeZone: "UTC" }),
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
