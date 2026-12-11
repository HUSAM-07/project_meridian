/**
 * The local data lake: Parquet files laid out exactly as they will be on R2, so the same
 * DuckDB queries run against `data/lake/...` today and `s3://meridian-lake/...` later.
 *
 *   bars_1d/symbol=SPY/data.parquet     (t, o, h, l, c, v)
 *   yield_curve/year=2026/data.parquet  (obs_date, tenor, yield_pct, source)
 *   macro_series/series=DGS10/data.parquet
 */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import type { Bar } from "@meridian/quant";

let conn: Promise<DuckDBConnection> | undefined;
/** One shared in-memory DuckDB connection per process. */
export function duck(): Promise<DuckDBConnection> {
  conn ??= DuckDBInstance.create(":memory:").then((db) => db.connect());
  return conn;
}

const sqlStr = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/** Write rows of plain objects to a Parquet file (via a temporary NDJSON file, which DuckDB types automatically). */
export async function writeParquet(path: string, rows: readonly object[]): Promise<void> {
  if (rows.length === 0) return;
  await mkdir(dirname(path), { recursive: true });
  const tmp = join(tmpdir(), `meridian-${process.pid}-${Date.now()}.ndjson`);
  await writeFile(tmp, rows.map((r) => JSON.stringify(r)).join("\n"));
  try {
    const c = await duck();
    await c.run(`COPY (SELECT * FROM read_json_auto(${sqlStr(tmp)})) TO ${sqlStr(path)} (FORMAT parquet, COMPRESSION zstd)`);
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Run a SQL query and return JSON-safe row objects. */
export async function query<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  const c = await duck();
  return (await c.runAndReadAll(sql)).getRowObjectsJson() as T[];
}

export const barsPath = (root: string, timeframe: "1d" | "1m", symbol: string): string =>
  join(root, `bars_${timeframe}`, `symbol=${symbol}`, "data.parquet");

export async function writeBars(root: string, timeframe: "1d" | "1m", symbol: string, bars: readonly Bar[]): Promise<string> {
  const path = barsPath(root, timeframe, symbol);
  await writeParquet(path, bars);
  return path;
}

export async function readBars(root: string, timeframe: "1d" | "1m", symbol: string): Promise<Bar[]> {
  const rows = await query<Record<string, number | string>>(
    `SELECT t, o, h, l, c, v FROM read_parquet(${sqlStr(barsPath(root, timeframe, symbol))}) ORDER BY t`,
  );
  return rows.map((r) => ({ t: Number(r.t), o: Number(r.o), h: Number(r.h), l: Number(r.l), c: Number(r.c), v: Number(r.v) }));
}

export { sqlStr };
