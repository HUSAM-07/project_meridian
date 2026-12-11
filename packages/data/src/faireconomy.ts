/**
 * FairEconomy (ForexFactory) weekly calendar feed. Unofficial and current-week only, but it is
 * the only free source of *consensus forecasts*, so MERIDIAN snapshots it from day one.
 * Timestamps carry a New York offset (e.g. -05:00); they are converted to UTC here.
 */
import { z } from "zod";
import { getText, type Fetch } from "./http.js";

export const FAIRECONOMY_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";

const RawEvent = z.object({
  title: z.string(),
  country: z.string(),
  date: z.string(),
  impact: z.string(),
  forecast: z.string().optional().default(""),
  previous: z.string().optional().default(""),
});

export interface CalendarEvent {
  /** Stable id: country + title + scheduled UTC time. */
  eventId: string;
  name: string;
  country: string;
  scheduledUtc: number;
  importance: string;
  unit: string | null;
  forecast: number | null;
  previous: number | null;
  forecastRaw: string;
  previousRaw: string;
}

/** Parse strings such as "0.9%", "-1.2%", "225K", "1.25B", "<0.10%" into numbers and a unit. */
export function parseFigure(s: string): { value: number | null; unit: string | null } {
  const m = s.trim().match(/^[<>]?(-?\d+(?:\.\d+)?)\s*(%|K|M|B|T)?$/i);
  if (!m) return { value: null, unit: null };
  const unit = m[2]?.toUpperCase() ?? null;
  return { value: Number(m[1]), unit };
}

export function parseFairEconomy(json: string): CalendarEvent[] {
  const raw = z.array(RawEvent).parse(JSON.parse(json));
  return raw.map((r) => {
    const scheduledUtc = Date.parse(r.date); // the ISO offset makes Date.parse return true UTC
    if (Number.isNaN(scheduledUtc)) throw new Error(`faireconomy: bad date ${r.date}`);
    const f = parseFigure(r.forecast);
    const p = parseFigure(r.previous);
    return {
      eventId: `${r.country}|${r.title}|${new Date(scheduledUtc).toISOString()}`,
      name: r.title,
      country: r.country,
      scheduledUtc,
      importance: r.impact,
      unit: f.unit ?? p.unit,
      forecast: f.value,
      previous: p.value,
      forecastRaw: r.forecast,
      previousRaw: r.previous,
    };
  });
}

export async function fetchFairEconomy(fetchImpl: Fetch = fetch): Promise<{ raw: string; events: CalendarEvent[] }> {
  // No retries: the feed allows only a few requests per IP per few minutes, and retrying a 429
  // just extends the block. Poll at most every few hours.
  const raw = await getText(FAIRECONOMY_URL, { headers: { "user-agent": "meridian-research/0.1" } }, fetchImpl, 0);
  return { raw, events: parseFairEconomy(raw) };
}
