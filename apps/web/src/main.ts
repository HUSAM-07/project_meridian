import "./style.css";
import { countdown, nyNow } from "./format";
import { RANGES, SYMBOLS, renderHistory, renderNext, renderPrice, renderRates, renderStatus, type HistoryFilter, type Range } from "./panels";
import type { LiveResult, Market, NextRelease, Rates, Research, Status } from "./types";

const $ = (id: string) => document.getElementById(id)!;
const els = { status: $("status"), price: $("price"), next: $("next"), rates: $("rates"), history: $("history") };

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body;
}
const settle = <T>(p: Promise<T>): Promise<T | Error> => p.catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));

const params = new URLSearchParams(location.search);
const state = {
  symbol: (SYMBOLS as readonly string[]).includes(params.get("symbol") ?? "") ? params.get("symbol")! : "SPY",
  range: (Object.keys(RANGES) as Range[]).find((r) => r === params.get("range")) ?? ("6M" as Range),
  filter: "All" as HistoryFilter,
  expanded: false,
  market: new Map<string, Market | Error>(),
  next: null as NextRelease[] | Error | null,
  research: null as Research | Error | null,
  live: [] as LiveResult[],
};

const research = () => (state.research instanceof Error ? null : state.research);
const drawPrice = () => renderPrice(els.price, state.market.get(state.symbol) ?? null, state.symbol, state.range);
const drawNext = () => renderNext(els.next, state.next, research(), state.symbol);
const drawHistory = () => renderHistory(els.history, state.research, state.filter, state.expanded, state.live);

async function loadMarket(symbol: string) {
  if (!state.market.has(symbol) || state.market.get(symbol) instanceof Error) {
    drawPrice();
    state.market.set(symbol, await settle(get<Market>(`/api/market?symbol=${symbol}`)));
  }
  if (symbol === state.symbol) drawPrice();
}

function syncUrl() {
  const p = new URLSearchParams({ symbol: state.symbol, range: state.range });
  history.replaceState(null, "", `?${p}`);
}

// Panel controls (delegated, so re-renders keep working).
els.price.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  if (b.dataset.symbol) {
    state.symbol = b.dataset.symbol;
    syncUrl();
    drawNext();
    void loadMarket(state.symbol);
  } else if (b.dataset.range) {
    state.range = b.dataset.range as Range;
    syncUrl();
    drawPrice();
  }
});
els.history.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  if (b.dataset.filter) state.filter = b.dataset.filter as HistoryFilter;
  if (b.dataset.expand !== undefined) state.expanded = !state.expanded;
  drawHistory();
});

async function refreshStatus() {
  const [s, live] = await Promise.all([settle(get<Status>("/api/status")), settle(get<LiveResult[]>("/api/live"))]);
  const changed = !(live instanceof Error) && JSON.stringify(live) !== JSON.stringify(state.live);
  if (!(live instanceof Error)) state.live = live;
  renderStatus(els.status, s instanceof Error ? null : s, state.live);
  if (changed && state.research) drawHistory();
}

async function init() {
  renderStatus(els.status, null);
  drawPrice();
  drawNext();
  renderRates(els.rates, null);
  drawHistory();

  void refreshStatus();
  void loadMarket(state.symbol);
  void settle(get<Rates>("/api/rates")).then((r) => renderRates(els.rates, r));
  const [next, res] = await Promise.all([settle(get<NextRelease[]>("/api/next")), settle(get<Research>("/research.json"))]);
  state.next = next;
  state.research = res;
  drawNext();
  drawHistory();
}

// Clock and countdowns tick each minute; data status refreshes every five.
setInterval(() => {
  document.querySelectorAll<HTMLElement>("[data-clock]").forEach((n) => (n.textContent = nyNow()));
  document.querySelectorAll<HTMLElement>("[data-countdown]").forEach((n) => (n.textContent = countdown(Number(n.dataset.countdown))));
}, 30_000);
setInterval(() => void refreshStatus(), 300_000);

void init();
