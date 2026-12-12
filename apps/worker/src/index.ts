/**
 * MERIDIAN worker. Cron-driven archivers, a read-only /api for the dashboard, and admin triggers.
 * The dashboard itself is static assets (apps/web/dist), served by Workers Static Assets.
 * Later phases add the ingestor Durable Object, Queue consumer and event Workflows here.
 */
import { nyToUtc } from "@meridian/data";
import { cached, isSymbol, json, market, nextReleases, rates, status } from "./api.js";
import { archiveCalendar, archiveFred, archiveTreasury, ingestCalendarPush } from "./archive.js";
import { liveResults, scheduleEvents, startEvent, type Release } from "./events.js";

export { EventWorkflow } from "./events.js";

export default {
  async scheduled(controller, env, ctx) {
    switch (controller.cron) {
      case "15 */6 * * *":
        // Calendar first, then (re)schedule event workflows for releases in the next 7 days.
        ctx.waitUntil(archiveCalendar(env).catch(() => null).then(() => scheduleEvents(env)));
        break;
      case "30 22 * * 1-5":
        ctx.waitUntil(Promise.allSettled([archiveTreasury(env), archiveFred(env)]));
        break;
    }
  },

  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/health") return json({ ok: true, service: "meridian" });

    if (url.pathname.startsWith("/api/") && req.method === "GET") {
      try {
        switch (url.pathname) {
          case "/api/status":
            return json(await status(env), 200, 30);
          case "/api/market": {
            const symbol = url.searchParams.get("symbol");
            if (!isSymbol(symbol)) return json({ error: "symbol must be SPY, QQQ, IWM or TLT" }, 400);
            return await cached(req, 900, ctx, () => market(env, symbol));
          }
          case "/api/rates":
            return await cached(req, 1800, ctx, () => rates(env));
          case "/api/next":
            return await cached(req, 1800, ctx, () => nextReleases(env));
          case "/api/live":
            return json(await liveResults(env), 200, 60);
        }
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, 502);
      }
      return json({ error: "not found" }, 404);
    }

    if (url.pathname === "/events") {
      const from = Date.now() - 86_400_000;
      const { results } = await env.DB.prepare(
        "SELECT name, country, scheduled_ts_utc, importance, forecast, previous, actual, unit FROM events WHERE scheduled_ts_utc >= ? ORDER BY scheduled_ts_utc LIMIT 200",
      ).bind(from).all();
      return json(results);
    }

    const authed = !!env.ADMIN_TOKEN && req.headers.get("authorization") === `Bearer ${env.ADMIN_TOKEN}`;

    // Off-Cloudflare fetchers push the raw calendar feed here (see `pnpm push:calendar`).
    if (url.pathname === "/admin/ingest/calendar" && req.method === "POST") {
      if (!authed) return json({ error: "unauthorized" }, 401);
      try {
        return json({ ok: true, result: await ingestCalendarPush(env, await req.text()) });
      } catch (e) {
        return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 400);
      }
    }

    // Measure one past release end to end (dry run / backfill): POST /admin/event {"release":"CPI","date":"2026-12-10"}
    if (url.pathname === "/admin/event" && req.method === "POST") {
      if (!authed) return json({ error: "unauthorized" }, 401);
      const b = (await req.json().catch(() => ({}))) as { release?: string; date?: string };
      if (!["CPI", "NFP", "FOMC"].includes(b.release ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(b.date ?? "")) return json({ error: "need release CPI|NFP|FOMC and date YYYY-MM-DD" }, 400);
      const release = b.release as Release, date = b.date!;
      const ts = nyToUtc(date, release === "FOMC" ? 14 : 8, release === "FOMC" ? 0 : 30);
      if (ts > Date.now() - 2 * 86_400_000) return json({ error: "backfill is for releases at least two days old" }, 400);
      return json({ ok: true, created: await startEvent(env, { release, date, ts, backfill: true }) });
    }

    // Manual triggers, e.g. POST /admin/run/fred-full with `Authorization: Bearer <ADMIN_TOKEN>`.
    const m = url.pathname.match(/^\/admin\/run\/([\w-]+)$/);
    if (m && req.method === "POST") {
      if (!authed) return json({ error: "unauthorized" }, 401);
      const jobs: Record<string, () => Promise<unknown>> = {
        calendar: () => archiveCalendar(env),
        treasury: () => archiveTreasury(env),
        fred: () => archiveFred(env),
        "fred-full": () => archiveFred(env, Date.now(), true),
        "schedule-events": () => scheduleEvents(env),
      };
      const job = jobs[m[1]!];
      if (!job) return json({ error: "unknown job" }, 404);
      try {
        return json({ ok: true, result: await job() });
      } catch (e) {
        return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
      }
    }
    return json({ error: "not found" }, 404);
  },
} satisfies ExportedHandler<Env>;
