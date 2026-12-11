/**
 * pnpm push:calendar — fetch the FairEconomy feed from this machine (not Cloudflare, whose
 * shared egress the feed rate-limits) and push the raw JSON to the deployed worker.
 * Needs MERIDIAN_URL and MERIDIAN_ADMIN_TOKEN in .env.
 */
import { fetchFairEconomy } from "@meridian/data";
import { requireEnv } from "./env.js";

const { raw, events } = await fetchFairEconomy();
const res = await fetch(`${requireEnv("MERIDIAN_URL")}/admin/ingest/calendar`, {
  method: "POST",
  headers: { authorization: `Bearer ${requireEnv("MERIDIAN_ADMIN_TOKEN")}`, "content-type": "application/json" },
  body: raw,
});
console.log(`fetched ${events.length} events -> worker ${res.status}: ${await res.text()}`);
if (!res.ok) process.exit(1);
