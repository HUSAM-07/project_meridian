/**
 * Alpaca market data v2 (Basic plan): historical bars incl. SIP since 2016, except the most
 * recent 15 minutes. adjustment=all back-adjusts for splits *and* dividends, which is what
 * a return series needs (the unadjusted close drops on ex-dividend days).
 */
import { z } from "zod";
import type { Bar } from "@meridian/quant";
import { getJson, type Fetch } from "./http.js";

const RawBar = z.object({ t: z.string(), o: z.number(), h: z.number(), l: z.number(), c: z.number(), v: z.number() });
const Resp = z.object({
  bars: z.record(z.string(), z.array(RawBar)).nullable(),
  next_page_token: z.string().nullable().optional(),
});

export interface AlpacaAuth {
  keyId: string;
  secretKey: string;
}

export async function fetchAlpacaBars(
  opts: { symbol: string; timeframe: "1Day" | "1Min" | "5Min" | "1Hour"; start: string; end?: string; auth: AlpacaAuth; feed?: "sip" | "iex"; pageDelayMs?: number },
  fetchImpl: Fetch = fetch,
): Promise<Bar[]> {
  const out: Bar[] = [];
  let token: string | null | undefined;
  do {
    const p = new URLSearchParams({
      symbols: opts.symbol,
      timeframe: opts.timeframe,
      start: opts.start,
      adjustment: "all",
      feed: opts.feed ?? "sip",
      limit: "10000",
    });
    if (opts.end) p.set("end", opts.end);
    if (token) p.set("page_token", token);
    const json = await getJson(
      `https://data.alpaca.markets/v2/stocks/bars?${p}`,
      { headers: { "APCA-API-KEY-ID": opts.auth.keyId, "APCA-API-SECRET-KEY": opts.auth.secretKey } },
      fetchImpl,
    );
    const r = Resp.parse(json);
    for (const b of r.bars?.[opts.symbol] ?? []) out.push({ t: Date.parse(b.t), o: b.o, h: b.h, l: b.l, c: b.c, v: b.v });
    token = r.next_page_token;
    // Basic plan allows 200 requests/min; a small delay keeps long pagination under it.
    if (token && opts.pageDelayMs) await new Promise((res) => setTimeout(res, opts.pageDelayMs));
  } while (token);
  return out;
}
