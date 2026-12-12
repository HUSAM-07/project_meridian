const MINUS = "−";

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function num(x: number, d = 2): string {
  const s = Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return x < 0 && Number(s.replace(/,/g, "")) !== 0 ? MINUS + s : s;
}

export function signed(x: number, d = 2): string {
  return (x > 0 ? "+" : "") + num(x, d);
}

/** A delta chip: arrow on a tint, colour only from the sign. */
export function chip(x: number | null, text: string): string {
  if (x === null || !Number.isFinite(x)) return `<span class="chip">—</span>`;
  const dir = x > 0 ? "up" : x < 0 ? "dn" : "";
  return `<span class="chip ${dir}"><i>${x > 0 ? "↑" : x < 0 ? "↓" : "·"}</i>${text}</span>`;
}

/** Figure with its unit in soft ink. */
export const fig = (value: string, unit = "") => `${value}${unit ? `<span class="u">${unit}</span>` : ""}`;

export function ago(ms: number, now = Date.now()): string {
  const m = Math.round((now - ms) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

export function countdown(ts: number, now = Date.now()): string {
  const m = Math.max(0, Math.floor((ts - now) / 60_000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `in ${d}d ${String(h).padStart(2, "0")}h`;
  if (h > 0) return `in ${h}h ${String(mm).padStart(2, "0")}m`;
  return `in ${mm}m`;
}

const nyFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function nyWhen(ts: number): string {
  const p = Object.fromEntries(nyFmt.formatToParts(ts).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day} ${p.month} · ${p.hour}:${p.minute} ET`;
}

const nyClock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const nyNow = () => `${nyClock.format(Date.now())} ET`;

const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
export const shortDate = (iso: string) => dayFmt.format(Date.parse(iso));

export const RELEASE_NAME: Record<string, string> = { CPI: "CPI m/m", NFP: "Nonfarm payrolls", FOMC: "FOMC decision" };

/** Headline values: CPI as % m/m, NFP as thousands of jobs. */
export function releaseValue(release: string, x: number): string {
  return release === "NFP" ? `${signed(x, 0)}k` : `${num(x, 2)}%`;
}
