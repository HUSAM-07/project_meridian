import { describe, expect, it } from "vitest";
import { fredUrl, nyDate, nyToUtc, normalizeTenor, parseFairEconomy, parseFigure, parseFred, parseTreasuryCsv, redact } from "../src/index.js";

describe("FairEconomy", () => {
  it("parses figures and units", () => {
    expect(parseFigure("0.9%")).toEqual({ value: 0.9, unit: "%" });
    expect(parseFigure("-1.2%")).toEqual({ value: -1.2, unit: "%" });
    expect(parseFigure("225K")).toEqual({ value: 225, unit: "K" });
    expect(parseFigure("<0.10%")).toEqual({ value: 0.1, unit: "%" });
    expect(parseFigure("")).toEqual({ value: null, unit: null });
  });
  it("converts New York offsets to UTC", () => {
    const [e] = parseFairEconomy(
      JSON.stringify([{ title: "CPI m/m", country: "USD", date: "2026-12-10T08:30:00-05:00", impact: "High", forecast: "0.3%", previous: "0.2%" }]),
    );
    expect(new Date(e!.scheduledUtc).toISOString()).toBe("2026-12-10T13:30:00.000Z");
    expect(e!.forecast).toBe(0.3);
    expect(e!.eventId).toBe("USD|CPI m/m|2026-12-10T13:30:00.000Z");
  });
});

describe("Treasury CSV", () => {
  it("normalizes tenors and rows", () => {
    expect(normalizeTenor('"1.5 Month"')).toBe("1.5M");
    expect(normalizeTenor("10 Yr")).toBe("10Y");
    const pts = parseTreasuryCsv('Date,"1 Mo","2 Yr","10 Yr"\n12/10/2026,4.29,4.78,4.93\n');
    expect(pts).toEqual([
      { obsDate: "2026-12-10", tenor: "1M", yieldPct: 4.29 },
      { obsDate: "2026-12-10", tenor: "2Y", yieldPct: 4.78 },
      { obsDate: "2026-12-10", tenor: "10Y", yieldPct: 4.93 },
    ]);
  });
});

describe("FRED", () => {
  it("maps '.' to null and keeps vintage windows", () => {
    const obs = parseFred("DGS10", {
      observations: [
        { realtime_start: "2026-12-10", realtime_end: "2026-12-10", date: "2026-12-09", value: "4.92" },
        { realtime_start: "2026-12-10", realtime_end: "2026-12-10", date: "2026-11-27", value: "." },
      ],
    });
    expect(obs[0]!.value).toBe(4.92);
    expect(obs[1]!.value).toBeNull();
  });
  it("first-release queries span all vintages", () => {
    const u = new URL(fredUrl({ seriesId: "CPIAUCSL", apiKey: "k", outputType: 4 }));
    expect(u.searchParams.get("realtime_start")).toBe("1776-07-04");
    expect(u.searchParams.get("realtime_end")).toBe("9999-12-31");
    expect(new URL(fredUrl({ seriesId: "DGS10", apiKey: "k" })).searchParams.has("realtime_start")).toBe(false);
  });
  it("redacts keys", () => {
    expect(redact("https://x?series_id=A&api_key=secret123&x=1")).toBe("https://x?series_id=A&api_key=REDACTED&x=1");
  });
});

describe("New York time", () => {
  it("08:30 ET is 13:30 UTC in winter and 12:30 UTC in summer", () => {
    expect(new Date(nyToUtc("2024-12-11", 8, 30)).toISOString()).toBe("2024-12-11T13:30:00.000Z");
    expect(new Date(nyToUtc("2024-07-11", 8, 30)).toISOString()).toBe("2024-07-11T12:30:00.000Z");
    // DST starts 2024-03-10: the week before and after differ by an hour in UTC
    expect(new Date(nyToUtc("2024-03-08", 8, 30)).toISOString()).toBe("2024-03-08T13:30:00.000Z");
    expect(new Date(nyToUtc("2024-03-12", 8, 30)).toISOString()).toBe("2024-03-12T12:30:00.000Z");
  });
  it("nyDate rolls over at New York midnight, not UTC midnight", () => {
    expect(nyDate(Date.parse("2024-12-12T03:00:00Z"))).toBe("2024-12-11");
  });
});
