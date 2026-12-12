/**
 * Live event measurement. One EventWorkflow instance per scheduled CPI / payrolls / FOMC release:
 *
 *   T−30m  freeze the consensus (latest FairEconomy forecast) and measure quiet control days
 *   T+21m  first read: pre-drift, T+1m, T+5m moves (Alpaca SIP lags 15 minutes)
 *   T+…    the actual print from FRED (first-release vintage), retried until it is published
 *   T+2h20 full 2-hour volatility decay and T+30m move
 *   close  move to the 16:00 ET close;  next close  move to the next session's close
 *
 * Every number uses packages/quant/src/reaction.ts, the same code as the historical study, so live
 * results can be pooled with it. The 6-hourly cron schedules instances up to a week ahead.
 */
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep, type WorkflowStepConfig } from "cloudflare:workers";
import {
  BLS_CPI_DATES,
  BLS_EMPSIT_DATES,
  FOMC_DECISIONS,
  FRED_RELEASES,
  expectedRefMonth,
  fetchAlpacaBars,
  fetchFred,
  fetchHeadline,
  fetchReleaseDates,
  nyDate,
  nyToUtc,
} from "@meridian/data";
import { controlMeasures, eventMeasures, type Bar, type ControlMeasures } from "@meridian/quant";
import { SYMBOLS, nextReleases } from "./api.js";

export type Release = "CPI" | "NFP" | "FOMC";
export interface EventParams { release: Release; date: string; ts: number; backfill?: boolean }

const M = 60_000;
const DAY = 86_400_000;
const N_CONTROL = 10;
const CALENDAR_NAME: Record<Release, string> = { CPI: "CPI m/m", NFP: "Non-Farm Employment Change", FOMC: "Federal Funds Rate" };

const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * DAY).toISOString().slice(0, 10);
const isWeekday = (ymd: string) => ![0, 6].includes(new Date(ymd).getUTCDay());
const nextWeekday = (ymd: string) => { let d = addDays(ymd, 1); while (!isWeekday(d)) d = addDays(d, 1); return d; };
/** NaN does not survive JSON (step results, D1 JSON columns): store it as null. */
const fin = (x: number) => (Number.isFinite(x) ? x : null);

export const eventKey = (p: Pick<EventParams, "release" | "date">) => `${p.release}:${p.date}`;

async function setResult(env: Env, key: string, fields: Record<string, unknown>) {
  const cols = Object.keys(fields);
  await env.DB.prepare(`UPDATE event_results SET ${cols.map((c, i) => `${c} = ?${i + 2}`).join(", ")}, updated_at = ?1 WHERE event_key = ?${cols.length + 2}`)
    .bind(Date.now(), ...Object.values(fields), key)
    .run();
}

function alpaca(env: Env) {
  if (!env.ALPACA_KEY_ID || !env.ALPACA_SECRET_KEY) throw new Error("ALPACA secrets not set");
  return { keyId: env.ALPACA_KEY_ID, secretKey: env.ALPACA_SECRET_KEY };
}

/** SIP 1-minute bars, stopping 16 minutes back (the Basic plan withholds the latest 15). */
async function sipBars(env: Env, symbol: string, from: number, to: number): Promise<Bar[]> {
  const end = Math.min(to, Date.now() - 16 * M);
  if (end <= from) return [];
  return fetchAlpacaBars({ symbol, timeframe: "1Min", start: new Date(from).toISOString(), end: new Date(end).toISOString(), auth: alpaca(env), pageDelayMs: 300 });
}

/** CPI, jobs and FOMC days are never controls (same rule as the historical study). */
async function busyDates(env: Env, date: string): Promise<Set<string>> {
  const from = addDays(date, -60);
  const fred = env.FRED_API_KEY;
  const past = fred
    ? (await Promise.all([FRED_RELEASES.CPI, FRED_RELEASES.EMPLOYMENT].map((releaseId) => fetchReleaseDates({ releaseId, apiKey: fred, from })))).flat()
    : [];
  return new Set([...past, ...BLS_CPI_DATES, ...BLS_EMPSIT_DATES, ...FOMC_DECISIONS]);
}

type Controls = Record<string, { rv30Ctrl: number | null; rvPreCtrl: number | null; decayCtrl: (number | null)[]; n: number }>;

export class EventWorkflow extends WorkflowEntrypoint<Env, EventParams> {
  async run(event: WorkflowEvent<EventParams>, step: WorkflowStep) {
    const { release, date, ts: T, backfill } = event.payload;
    const env = this.env;
    const key = eventKey(event.payload);
    const [hh, mm] = release === "FOMC" ? [14, 0] : [8, 30];
    const close = nyToUtc(date, 16, 0);
    const nextDate = nextWeekday(date);
    const nextClose = nyToUtc(nextDate, 16, 0);
    // sleepUntil rejects past times; skip those (backfills, or an instance created late). Steps match
    // by name on replay, so a skipped sleep stays skipped.
    const wait = async (name: string, at: number) => {
      if (at > Date.now() + 1000) await step.sleepUntil(name, at);
    };

    await step.do("register", async () => {
      await env.DB.prepare(
        `INSERT INTO event_results (event_key, release, release_date, scheduled_ts_utc, status, workflow_id, note, updated_at)
         VALUES (?1, ?2, ?3, ?4, 'scheduled', ?5, ?6, ?7)
         ON CONFLICT (event_key) DO UPDATE SET workflow_id = ?5, note = ?6, updated_at = ?7`,
      ).bind(key, release, date, T, event.instanceId, backfill ? "backfill: consensus not archived for this date" : null, Date.now()).run();
      return key;
    });

    // ── T−30m: freeze the consensus as it stood before the print ──
    await wait("until T-30m", T - 30 * M);
    await step.do("consensus", async () => {
      const ev = backfill
        ? null
        : await env.DB.prepare(
            "SELECT forecast, previous, unit, forecast_snapshot_ts FROM events WHERE name = ? AND scheduled_ts_utc BETWEEN ? AND ? ORDER BY scheduled_ts_utc LIMIT 1",
          ).bind(CALENDAR_NAME[release], T - 3_600_000, T + 3_600_000).first<{ forecast: number | null; previous: number | null; unit: string | null; forecast_snapshot_ts: number | null }>();
      await setResult(env, key, { consensus: ev?.forecast ?? null, previous: ev?.previous ?? null, unit: ev?.unit ?? null, consensus_ts: ev?.forecast_snapshot_ts ?? null, status: "armed" });
      return ev ?? null;
    });

    // ── Quiet control days: same clock window, prior weekdays that are not release days ──
    const controls = await step.do("controls", { retries: { limit: 5, delay: "1 minute", backoff: "exponential" }, timeout: "10 minutes" }, async () => {
      const busy = await busyDates(env, date);
      const candidates: string[] = [];
      for (let d = addDays(date, -1); candidates.length < N_CONTROL + 5; d = addDays(d, -1)) if (isWeekday(d) && !busy.has(d)) candidates.push(d);
      const out: Controls = {};
      for (const symbol of SYMBOLS) {
        const bars = await sipBars(env, symbol, nyToUtc(candidates.at(-1)!, 4, 0), nyToUtc(candidates[0]!, 20, 0));
        const have = new Set(bars.map((b) => nyDate(b.t)));
        const days = candidates.filter((d) => have.has(d)).slice(0, N_CONTROL);
        const c: ControlMeasures = controlMeasures(bars, days.map((d) => nyToUtc(d, hh, mm)));
        out[symbol] = { rv30Ctrl: fin(c.rv30Ctrl), rvPreCtrl: fin(c.rvPreCtrl), decayCtrl: c.decayCtrl.map(fin), n: days.length };
      }
      return out;
    });

    const measure = async (stage: string) => {
      for (const symbol of SYMBOLS) {
        const bars = await sipBars(env, symbol, nyToUtc(date, 4, 0), nyToUtc(nextDate, 20, 0));
        const nextHasBars = bars.some((b) => nyDate(b.t) === nextDate);
        const m = eventMeasures(bars, T, close, nextHasBars ? nextClose : null);
        const c = controls[symbol]!;
        await env.DB.prepare(
          `INSERT OR REPLACE INTO event_reactions (event_key, symbol, pre, r1m, r5m, r30m, r_close, r_next, rv30, rv30_ctrl, rv_pre, rv_pre_ctrl,
             decay_json, decay_ctrl_json, n_ctrl, source, measured_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, 'alpaca-sip', ?16)`,
        ).bind(key, symbol, fin(m.pre), fin(m.r1m), fin(m.r5m), fin(m.r30m), fin(m.rClose), fin(m.rNext), fin(m.rv30), c.rv30Ctrl, fin(m.rvPre), c.rvPreCtrl,
          JSON.stringify(m.decay.map(fin)), JSON.stringify(c.decayCtrl), c.n, Date.now()).run();
      }
      return stage;
    };
    const retry: WorkflowStepConfig = { retries: { limit: 5, delay: "2 minutes", backoff: "exponential" }, timeout: "10 minutes" };

    // ── T+21m: first read ──
    await wait("until T+21m", T + 21 * M);
    await step.do("measure: first read", retry, async () => {
      await measure("first read");
      await setResult(env, key, { status: "measuring" });
      return "ok";
    });

    // ── The print itself, retried until FRED has the new month ──
    try {
      await step.do("actual", { retries: { limit: 20, delay: "15 minutes", backoff: "constant" }, timeout: "5 minutes" }, async () => {
        if (!env.FRED_API_KEY) throw new Error("FRED_API_KEY not set");
        let actual: number, published: number, refMonth: string | null = null;
        if (release === "FOMC") {
          // Upper bound of the target range, effective the day after the decision.
          const obs = (await fetchFred({ seriesId: "DFEDTARU", apiKey: env.FRED_API_KEY, observationStart: addDays(date, 1) })).filter((o) => o.value !== null);
          if (!obs[0]) throw new Error("DFEDTARU not yet published");
          actual = published = obs[0].value!;
        } else {
          const h = await fetchHeadline(release, date, env.FRED_API_KEY);
          if (!h || h.refMonth !== expectedRefMonth(date)) throw new Error(`${release} ${expectedRefMonth(date)} not yet on FRED`);
          ({ actual, published, refMonth } = h);
        }
        const row = await env.DB.prepare("SELECT consensus FROM event_results WHERE event_key = ?").bind(key).first<{ consensus: number | null }>();
        const surprise = row?.consensus == null ? null : published - row.consensus;
        await setResult(env, key, { actual, actual_published: published, ref_month: refMonth, surprise });
        return { actual, published, surprise };
      });
    } catch (e) {
      await step.do("actual failed", async () => {
        await setResult(env, key, { note: `actual unavailable: ${e instanceof Error ? e.message : String(e)}` });
        return "noted";
      });
    }

    // ── Later reads: full two-hour decay, the close, the next close ──
    const stages: [string, number][] = [
      ["two hours", T + 140 * M],
      ["close", close + 20 * M],
      ["next close", nextClose + 20 * M],
    ];
    let last = T + 21 * M;
    for (const [stage, at] of stages) {
      if (at <= last) continue; // FOMC at 14:00: the two-hour read already lands after the close
      last = at;
      await wait(`until ${stage}`, at);
      await step.do(`measure: ${stage}`, retry, () => measure(stage));
    }
    await step.do("complete", async () => {
      await setResult(env, key, { status: "complete" });
      return "complete";
    });
    return { key };
  }
}

/** Create an instance for every release in the next 7 days that has none yet. Safe to call repeatedly. */
export async function scheduleEvents(env: Env, now = Date.now()) {
  const upcoming = (await nextReleases(env)).filter((r) => r.ts > now && r.ts - now < 7 * DAY);
  const created: string[] = [];
  for (const r of upcoming) {
    const params: EventParams = { release: r.release as Release, date: nyDate(r.ts), ts: r.ts };
    if (await startEvent(env, params)) created.push(eventKey(params));
  }
  return { detail: `${upcoming.length} upcoming, created ${created.join(", ") || "none"}`, key: null };
}

/** Start the workflow for one release; returns false if one already exists for it. */
export async function startEvent(env: Env, params: EventParams): Promise<boolean> {
  const id = `${params.release}-${params.date}${params.backfill ? "-backfill" : ""}`;
  try {
    await env.EVENT_WORKFLOW.get(id);
    return false;
  } catch {
    await env.EVENT_WORKFLOW.create({ id, params });
    return true;
  }
}

/** Recent live results with each ETF's reaction, newest first. */
export async function liveResults(env: Env, limit = 12) {
  const { results } = await env.DB.prepare("SELECT * FROM event_results ORDER BY scheduled_ts_utc DESC LIMIT ?").bind(limit).all<Record<string, unknown>>();
  if (!results.length) return [];
  const keys = results.map((r) => r.event_key as string);
  const { results: rx } = await env.DB.prepare(
    `SELECT event_key, symbol, pre, r1m, r5m, r30m, r_close, r_next, rv30, rv30_ctrl, n_ctrl, measured_at FROM event_reactions WHERE event_key IN (${keys.map(() => "?").join(",")})`,
  ).bind(...keys).all<Record<string, unknown>>();
  return results.map((r) => ({ ...r, reactions: rx.filter((x) => x.event_key === r.event_key) }));
}

