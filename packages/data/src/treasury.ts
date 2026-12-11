/**
 * US Treasury daily par yield curve (CSV, no key). Built from ~3:30pm New York bid quotes,
 * so each row is an end-of-day curve, not intraday.
 */
import { getText, type Fetch } from "./http.js";

export interface YieldPoint {
  obsDate: string; // YYYY-MM-DD
  tenor: string; // e.g. "2Y", "3M", "1.5M"
  yieldPct: number;
}

export const treasuryCsvUrl = (year: number): string =>
  `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`;

/** "1 Mo" -> "1M", "1.5 Month" -> "1.5M", "10 Yr" -> "10Y". */
export function normalizeTenor(h: string): string {
  const m = h.replace(/"/g, "").trim().match(/^(\d+(?:\.\d+)?)\s*(Mo|Month|Yr)$/i);
  if (!m) throw new Error(`treasury: unknown tenor header ${h}`);
  return `${m[1]}${m[2]!.toLowerCase().startsWith("y") ? "Y" : "M"}`;
}

export function parseTreasuryCsv(csv: string): YieldPoint[] {
  const lines = csv.trim().split(/\r?\n/);
  const header = lines[0]!.split(",");
  const tenors = header.slice(1).map(normalizeTenor);
  const out: YieldPoint[] = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    const [mm, dd, yyyy] = cells[0]!.split("/");
    const obsDate = `${yyyy}-${mm}-${dd}`;
    tenors.forEach((tenor, i) => {
      const v = cells[i + 1];
      if (v !== undefined && v !== "" && v !== "N/A") out.push({ obsDate, tenor, yieldPct: Number(v) });
    });
  }
  return out;
}

export async function fetchTreasuryYear(year: number, fetchImpl: Fetch = fetch): Promise<{ raw: string; points: YieldPoint[] }> {
  const raw = await getText(treasuryCsvUrl(year), {}, fetchImpl);
  return { raw, points: parseTreasuryCsv(raw) };
}
