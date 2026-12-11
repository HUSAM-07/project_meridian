import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Repo root, and the local lake under data/lake (gitignored). */
export const ROOT = resolve(fileURLToPath(import.meta.url), "../../../..");
export const LAKE = resolve(ROOT, "data/lake");
export const REPORTS = resolve(ROOT, "data/reports");

const envFile = resolve(ROOT, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name}. Copy .env.example to .env and fill it in.`);
  return v;
}

/** Tiny argv parser: --key value, --flag. */
export function args(): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    const k = a[i]!;
    if (!k.startsWith("--")) continue;
    const next = a[i + 1];
    if (next && !next.startsWith("--")) {
      out[k.slice(2)] = next;
      i++;
    } else out[k.slice(2)] = true;
  }
  return out;
}
