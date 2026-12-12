/**
 * New York wall-clock <-> UTC. US releases are scheduled in New York time (08:30 ET), whose
 * UTC offset flips with daylight saving: 08:30 ET is 13:30 UTC in winter and 12:30 UTC in summer.
 */
const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Minutes to add to UTC to get New York wall time at instant `ts` (-300 in EST, -240 in EDT). */
export function nyOffsetMinutes(ts: number): number {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  const wallAsUtc = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
  return Math.round((wallAsUtc - Math.floor(ts / 1000) * 1000) / 60_000);
}

/** UTC epoch ms of a New York wall-clock time on date `ymd` (YYYY-MM-DD). */
export function nyToUtc(ymd: string, hour: number, minute = 0): number {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  const naive = Date.UTC(y, m - 1, d, hour, minute);
  // Two passes handle instants near the DST switch (which happens at 02:00, far from 08:30 anyway).
  let utc = naive - nyOffsetMinutes(naive + 5 * 3_600_000) * 60_000;
  utc = naive - nyOffsetMinutes(utc) * 60_000;
  return utc;
}

/** New York calendar date (YYYY-MM-DD) of instant `ts`. */
export function nyDate(ts: number): string {
  return new Date(ts + nyOffsetMinutes(ts) * 60_000).toISOString().slice(0, 10);
}
