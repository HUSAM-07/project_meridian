import { drawCandles } from "./chart";
import { RELEASE_NAME, ago, chip, countdown, esc, fig, num, nyNow, nyWhen, releaseValue, shortDate, signed } from "./format";
import type { HistoryRow, LiveResult, Market, NextRelease, Rates, Research, Status, Study } from "./types";

export const SYMBOLS = ["SPY", "QQQ", "IWM", "TLT"] as const;
export const RANGES = { "3M": 63, "6M": 126, "1Y": 252 } as const;
export type Range = keyof typeof RANGES;

const seg = (label: string, items: readonly string[], active: string, attr: string) =>
  `<div class="seg" role="group" aria-label="${label}">${items
    .map((x) => `<button type="button" data-${attr}="${x}"${x === active ? ' aria-pressed="true"' : ""}>${x}</button>`)
    .join("")}</div>`;

const panelError = (title: string, msg: string) =>
  `<div class="bar"><h2>${title}</h2></div><p class="empty">Couldn't load: ${esc(msg)}</p>`;

// ── 1. Status bar ────────────────────────────────────────────────────────────────────────────

const JOBS: { label: string; jobs: string[]; freshH: number }[] = [
  { label: "Calendar", jobs: ["faireconomy-push", "faireconomy"], freshH: 12 },
  { label: "Treasury", jobs: ["treasury"], freshH: 96 },
  { label: "FRED", jobs: ["fred"], freshH: 96 },
];

export function renderStatus(el: HTMLElement, s: Status | null, live: LiveResult[] = []): void {
  const items = JOBS.map(({ label, jobs, freshH }) => {
    const rows = s?.jobs.filter((j) => jobs.includes(j.job)) ?? [];
    const lastOk = Math.max(0, ...rows.map((r) => r.last_ok_ts ?? 0));
    const state = !s ? "unknown" : lastOk && Date.now() - lastOk < freshH * 3_600_000 ? "ok" : "stale";
    const note = lastOk ? ago(lastOk) : "never";
    return `<span class="item"><i class="dot ${state}" aria-hidden="true"></i>${label} <em>${note}</em></span>`;
  }).join("");
  const consensus = s
    ? `<span class="item">Consensus archive <em>${s.consensusSnapshots} snapshots${s.consensusSince ? ` since ${shortDate(new Date(s.consensusSince).toISOString())}` : ""}</em></span>`
    : "";
  const watching = live.filter((r) => r.status !== "complete").sort((a, b) => a.scheduled_ts_utc - b.scheduled_ts_utc)[0];
  const watch = watching
    ? `<span class="item"><i class="dot ${watching.status === "failed" ? "stale" : "ok"}" aria-hidden="true"></i>Event watch <em>${watching.release} ${shortDate(watching.release_date)} · ${watching.status}</em></span>`
    : "";
  el.innerHTML = `<span class="brand">MERIDIAN</span>${items}${consensus}${watch}<span class="clock" data-clock>${nyNow()}</span>`;
}

// ── 2. Price + support/resistance ────────────────────────────────────────────────────────────

let priceObserver: ResizeObserver | null = null;

export function renderPrice(el: HTMLElement, m: Market | Error | null, symbol: string, range: Range): void {
  const head = `<div class="bar"><h2>${symbol}</h2><span class="sub">Daily · support / resistance</span>
    ${seg("Symbol", SYMBOLS, symbol, "symbol")}${seg("Range", Object.keys(RANGES), range, "range")}</div>`;
  if (m === null) return void (el.innerHTML = `${head}<p class="empty">Loading…</p>`);
  if (m instanceof Error) return void (el.innerHTML = `${head}<p class="empty">Couldn't load prices: ${esc(m.message)}</p>`);

  const day = (m.close / m.prevClose - 1) * 100;
  const above = m.levels.filter((l) => l.price > m.close).sort((a, b) => a.price - b.price)[0];
  const below = m.levels.filter((l) => l.price <= m.close).sort((a, b) => b.price - a.price)[0];
  const lvl = (l: typeof above) => (l ? fig(num(l.price), "$") : "—");
  const lvlNote = (l: typeof above) => (l ? `<span class="chip">${signed(l.distanceAtr, 1)} ATR · ${l.touches} touches</span>` : "");
  el.innerHTML = `${head}
    <div class="stats four">
      <div><div class="k">Close · ${shortDate(new Date(m.asOf).toISOString())}</div><div class="v">${fig(num(m.close), "$")}</div>${chip(day, `${num(Math.abs(day))}%`)}</div>
      <div><div class="k">ATR(14)</div><div class="v">${fig(num(m.atr), "$")}</div><span class="chip">${num((m.atr / m.close) * 100)}% of price</span></div>
      <div><div class="k">Nearest resistance</div><div class="v">${lvl(above)}</div>${lvlNote(above)}</div>
      <div><div class="k">Nearest support</div><div class="v">${lvl(below)}</div>${lvlNote(below)}</div>
    </div>
    <div class="plot"><canvas aria-label="${symbol} daily candles with support and resistance levels"></canvas></div>
    <p class="foot">Levels: swing pivots clustered by ATR, weighted by volume and recency. In backtests (2016–2026) they bounced no more often than random lines, so read them as context, not signals.</p>`;
  const cv = el.querySelector("canvas")!;
  const bars = m.bars.slice(-RANGES[range]);
  const draw = () => drawCandles(cv, bars, m.levels);
  priceObserver?.disconnect();
  priceObserver = new ResizeObserver(draw);
  priceObserver.observe(cv);
  void document.fonts.ready.then(draw);
}

// ── 3. Next release ──────────────────────────────────────────────────────────────────────────

/** Catmull-Rom through points, as cubic Bézier segments. */
function smooth(pts: [number, number][], start: "M" | "L" = "M"): string {
  let d = `${start}${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]!.toFixed(1)} ${c1[1]!.toFixed(1)} ${c2[0]!.toFixed(1)} ${c2[1]!.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Glowing stream whose thickness is event-day vol ÷ normal-day vol, minute by minute after the release. */
function decayGlow(s: Study): string {
  const W = 560, H = 170, mid = 86, maxMin = 120;
  const pts = [{ minute: 0, ratio: 1 }, ...s.decay].filter((d) => d.minute <= maxMin);
  const maxR = Math.max(...pts.map((p) => p.ratio));
  const unit = (mid - 30) / maxR; // half-height per 1× of normal vol
  const x = (m: number) => 8 + (m / maxMin) * (W - 16);
  const band = (k: number) => {
    const upper = pts.map((p) => [x(p.minute), mid - Math.max(1, p.ratio * unit * k)] as [number, number]);
    const lower = pts.map((p) => [x(p.minute), mid + Math.max(1, p.ratio * unit * k)] as [number, number]).reverse();
    return `${smooth(upper)} ${smooth(lower, "L")} Z`;
  };
  const at = (m: number) => s.decay.find((d) => d.minute === m)?.ratio ?? null;
  const pill = (m: number) => {
    const r = at(m);
    if (r === null) return "";
    const cx = x(m);
    return `<line x1="${cx}" y1="22" x2="${cx}" y2="146" stroke="#000" stroke-width="2.5"/>
      <rect x="${cx - 28}" y="8" width="56" height="22" rx="11" fill="#000"/><text class="pill" x="${cx}" y="23" text-anchor="middle">${num(r, 1)}×</text>
      <text class="ax" x="${cx}" y="164" text-anchor="middle">+${m}m</text>`;
  };
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${s.symbol} volatility after ${s.release}: ${num(at(5) ?? 0, 1)} times normal at five minutes, ${num(at(60) ?? 0, 1)} times at an hour">
    <defs>
      <radialGradient id="halo" cx="0.18" cy="0.5" r="0.6"><stop offset="0" stop-color="#1a3fd0" stop-opacity=".45"/><stop offset="1" stop-color="#030203" stop-opacity="0"/></radialGradient>
      <linearGradient id="core" x1="0" x2="1"><stop offset="0" stop-color="#14f8b0"/><stop offset=".3" stop-color="#15c6cd"/><stop offset="1" stop-color="#15c6cd" stop-opacity=".55"/></linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#halo)"/>
    <path d="${band(1)}" fill="#4a2d9e"/><path d="${band(0.72)}" fill="#3b5bdb"/><path d="${band(0.44)}" fill="url(#core)"/>
    ${pill(5)}${pill(30)}${pill(60)}
  </svg>`;
}

export function renderNext(el: HTMLElement, list: NextRelease[] | Error | null, research: Research | null, symbol: string): void {
  if (list === null) return void (el.innerHTML = `<div class="bar"><h2>Next release</h2></div><p class="empty">Loading…</p>`);
  if (list instanceof Error) return void (el.innerHTML = panelError("Next release", list.message));
  const n = list[0];
  if (!n) return void (el.innerHTML = `<div class="bar"><h2>Next release</h2></div><p class="empty">No scheduled release found.</p>`);

  const study = research?.studies.find((s) => s.release === n.release && s.symbol === symbol) ?? null;
  const val = (x: number | null) => (x === null ? `<span class="dim">—</span>` : fig(num(x, n.release === "NFP" ? 0 : 1), n.unit ?? ""));
  const beta = study
    ? fig(signed(study.beta5m.bpPerSigma, 1), " bp/σ") + `<div class="note">${symbol} at +5m · p ${study.beta5m.p}</div>`
    : `<span class="dim">—</span>`;
  const later = list.slice(1).map((x) => `<li><span>${RELEASE_NAME[x.release] ?? x.release}</span><span class="dim">${nyWhen(x.ts)}</span><span>${countdown(x.ts)}</span></li>`).join("");

  el.innerHTML = `<div class="bar"><h2>${RELEASE_NAME[n.release] ?? n.release}</h2><span class="sub">${nyWhen(n.ts)}</span><span class="count" data-countdown="${n.ts}">${countdown(n.ts)}</span></div>
    <div class="stats three">
      <div><div class="k">Consensus</div><div class="v">${val(n.forecast)}</div>${n.forecast === null ? `<div class="note">posts the week of release</div>` : ""}</div>
      <div><div class="k">Prior</div><div class="v">${val(n.previous)}</div></div>
      <div><div class="k">Surprise β</div><div class="v sm">${beta}</div></div>
    </div>
    ${study
      ? `<div class="glow">${decayGlow(study)}</div><p class="foot">${symbol} volatility vs a normal day · ${study.n} ${n.release} releases since 2016</p>`
      : `<p class="empty">${n.release === "FOMC" ? "FOMC decisions aren't in the event study yet." : "No study for this release."}</p>`}
    ${later ? `<ul class="later">${later}</ul>` : ""}`;
}

// ── 4. Rates + curve ─────────────────────────────────────────────────────────────────────────

const SERIES_LABEL: Record<string, string> = { DFF: "Fed funds", T10Y2Y: "2s10s", BAMLH0A0HYM2: "HY spread", BAMLC0A0CM: "IG spread", T10YIE: "10Y breakeven", SOFR: "SOFR" };

function curveSvg(c: NonNullable<Rates["curve"]>): string {
  const W = 420, H = 150, l = 8, r = 40, t = 12, b = 22;
  const vals = c.tenors.flatMap((x) => [x.now, x.prior ?? x.now]);
  const lo = Math.floor((Math.min(...vals) - 0.1) * 4) / 4, hi = Math.ceil((Math.max(...vals) + 0.1) * 4) / 4;
  const x = (i: number) => l + (i / (c.tenors.length - 1)) * (W - l - r);
  const y = (v: number) => t + ((hi - v) / (hi - lo)) * (H - t - b);
  const line = (k: "now" | "prior") =>
    c.tenors.map((p, i) => (p[k] === null ? "" : `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(p[k]!).toFixed(1)}`)).join(" ");
  const show = new Set(["3M", "1Y", "2Y", "5Y", "10Y", "30Y"]);
  const ticks = c.tenors.map((p, i) => (show.has(p.tenor) ? `<text class="ax" x="${x(i)}" y="${H - 6}" text-anchor="middle">${p.tenor}</text>` : "")).join("");
  const grid = [0, 1, 2].map((k) => { const v = lo + ((hi - lo) * k) / 2; return `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" stroke="#1d1d20"/><text class="ax" x="${W - 4}" y="${y(v) + 3}" text-anchor="end">${num(v)}</text>`; }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Treasury yield curve on ${c.asOf}${c.prior ? ` against ${c.prior}` : ""}">
    ${grid}${c.prior ? `<path d="${line("prior")}" fill="none" stroke="#6a6d70" stroke-dasharray="3 3"/>` : ""}
    <path d="${line("now")}" fill="none" stroke="#d8e1e3" stroke-width="1.5"/>
    ${c.tenors.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.now)}" r="2" fill="#d8e1e3"/>`).join("")}${ticks}</svg>`;
}

export function renderRates(el: HTMLElement, rates: Rates | Error | null): void {
  if (rates === null) return void (el.innerHTML = `<div class="bar"><h2>Rates &amp; curve</h2></div><p class="empty">Loading…</p>`);
  if (rates instanceof Error) return void (el.innerHTML = panelError("Rates &amp; curve", rates.message));
  const c = rates.curve;
  const tenor = (t: string) => c?.tenors.find((x) => x.tenor === t);
  const bp = (d: number | null) => (d === null ? "—" : `${num(Math.abs(d * 100), 0)}bp`);
  const cells: { k: string; v: number | null; d: number | null }[] = [
    { k: "2Y", v: tenor("2Y")?.now ?? null, d: tenor("2Y")?.prior != null ? tenor("2Y")!.now - tenor("2Y")!.prior! : null },
    { k: "10Y", v: tenor("10Y")?.now ?? null, d: tenor("10Y")?.prior != null ? tenor("10Y")!.now - tenor("10Y")!.prior! : null },
    ...["T10Y2Y", "DFF", "BAMLH0A0HYM2", "BAMLC0A0CM"].map((id) => {
      const s = rates.series.find((x) => x.id === id);
      return { k: SERIES_LABEL[id]!, v: s?.value ?? null, d: s?.change ?? null };
    }),
  ];
  el.innerHTML = `<div class="bar"><h2>Rates &amp; curve</h2><span class="sub">${c ? `${shortDate(c.asOf)}${c.prior ? ` · dashed ${shortDate(c.prior)}` : ""}` : ""}</span></div>
    ${c ? `<div class="curve">${curveSvg(c)}</div>` : `<p class="empty">No Treasury curve archived yet.</p>`}
    <div class="stats three tight">${cells
      .map((x) => `<div><div class="k">${x.k}</div><div class="v sm">${x.v === null ? "—" : fig(num(x.v), "%")}</div>${chip(x.d, bp(x.d))}</div>`)
      .join("")}</div>
    <p class="foot">Changes over about one month. Treasury par curve and FRED, archived daily.</p>`;
}

// ── 5. Release history ───────────────────────────────────────────────────────────────────────

export type HistoryFilter = "All" | "CPI" | "NFP";

/** Live (Workflow-measured) results not yet in the study's history, as history rows. */
interface LiveMeta { consensus: number | null; surprise: number | null; unit: string | null }
type Row = HistoryRow & { live?: LiveMeta };

function liveRows(live: LiveResult[], research: Research): Row[] {
  const known = new Set(research.history.map((h) => `${h.release}:${h.date}`));
  return live
    .filter((r) => r.release !== "FOMC" && r.actual_published !== null && !known.has(r.event_key))
    .map((r) => ({
      release: r.release,
      date: r.release_date,
      actual: r.actual_published!,
      expected: r.consensus ?? NaN,
      S: NaN,
      etf: Object.fromEntries(r.reactions.map((x) => [x.symbol, { r5m: x.r5m ?? NaN, volRatio: x.rv30 && x.rv30_ctrl ? x.rv30 / x.rv30_ctrl : null }])),
      live: { consensus: r.consensus, surprise: r.surprise, unit: r.unit },
    }));
}

export function renderHistory(el: HTMLElement, research: Research | Error | null, filter: HistoryFilter, expanded: boolean, live: LiveResult[] = []): void {
  const head = (extra = "") => `<div class="bar"><h2>Release history</h2><span class="sub">First 5 minutes after the print</span>${extra}</div>`;
  if (research === null) return void (el.innerHTML = `${head()}<p class="empty">Loading…</p>`);
  if (research instanceof Error) return void (el.innerHTML = panelError("Release history", research.message));
  const rows: Row[] = [...liveRows(live, research), ...research.history].filter((h) => filter === "All" || h.release === filter);
  const shown = expanded ? rows : rows.slice(0, 10);
  const bpCell = (h: HistoryRow, s: string) => {
    const e = h.etf[s];
    if (!e || !Number.isFinite(e.r5m)) return `<td class="n dim">—</td>`;
    return `<td class="n ${e.r5m > 0 ? "up" : e.r5m < 0 ? "dn" : ""}">${signed(e.r5m, 0)}<span class="u">bp</span></td>`;
  };
  el.innerHTML = `${head(seg("Release", ["All", "CPI", "NFP"], filter, "filter"))}
    <div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Release</th><th class="n">Actual</th><th class="n">Expected</th><th class="n">Surprise</th>
        <th class="n">SPY</th><th class="n">QQQ</th><th class="n">TLT</th><th class="n">SPY vol</th></tr></thead>
      <tbody>${shown
        .map((h) => {
          const lv = h.live;
          const expected = lv
            ? lv.consensus === null ? `<span class="dim">—</span>` : `${releaseValue(h.release, lv.consensus)} <span class="tag">cons.</span>`
            : `${releaseValue(h.release, h.expected)} <span class="tag">model</span>`;
          const surprise = lv
            ? lv.surprise === null ? `<span class="dim">—</span>` : `${h.release === "NFP" ? `${signed(lv.surprise, 0)}k` : `${signed(lv.surprise, 1)}%`}`
            : `${signed(h.S, 2)}<span class="u">σ</span>`;
          return `<tr${lv ? ' class="live"' : ""}><td>${shortDate(h.date)}${lv ? ' <span class="tag">live</span>' : ""}</td><td>${h.release}</td><td class="n">${releaseValue(h.release, h.actual)}</td>
          <td class="n dim">${expected}</td><td class="n">${surprise}</td>
          ${bpCell(h, "SPY")}${bpCell(h, "QQQ")}${bpCell(h, "TLT")}
          <td class="n">${h.etf.SPY?.volRatio != null ? fig(num(h.etf.SPY.volRatio, 1), "×") : "—"}</td></tr>`;
        })
        .join("")}</tbody>
    </table></div>
    <div class="foot row"><span>model = AR(1) expectation on first-release data, surprise in σ. live = measured by the event Workflow against the archived consensus, surprise in the release's units. Vol = first 30 min vs 10 normal days.</span>
      ${rows.length > 10 ? `<button type="button" class="link" data-expand>${expanded ? "Show fewer" : `Show all ${rows.length}`}</button>` : ""}</div>`;
}
