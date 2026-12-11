/**
 * MERIDIAN worker (Phase 0). Cron-driven archivers plus a tiny admin/API surface.
 * Later phases add the ingestor Durable Object, Queue consumer and event Workflows here.
 */
import { archiveCalendar, archiveFred, archiveTreasury, ingestCalendarPush } from "./archive.js";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json" } });

export default {
  async scheduled(controller, env, ctx) {
    switch (controller.cron) {
      case "15 */6 * * *":
        ctx.waitUntil(archiveCalendar(env));
        break;
      case "30 22 * * 1-5":
        ctx.waitUntil(Promise.allSettled([archiveTreasury(env), archiveFred(env)]));
        break;
    }
  },

  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/health") return json({ ok: true, service: "meridian" });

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

    // Manual triggers, e.g. POST /admin/run/fred-full with `Authorization: Bearer <ADMIN_TOKEN>`.
    const m = url.pathname.match(/^\/admin\/run\/([\w-]+)$/);
    if (m && req.method === "POST") {
      if (!authed) return json({ error: "unauthorized" }, 401);
      const jobs: Record<string, () => Promise<unknown>> = {
        calendar: () => archiveCalendar(env),
        treasury: () => archiveTreasury(env),
        fred: () => archiveFred(env),
        "fred-full": () => archiveFred(env, Date.now(), true),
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
