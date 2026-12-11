import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { query, readBars, writeBars } from "../src/index.js";

describe("lake", async () => {
  const root = await mkdtemp(join(tmpdir(), "lake-"));
  afterAll(() => rm(root, { recursive: true, force: true }));
  it("round-trips bars through Parquet", async () => {
    const bars = [
      { t: 1700000000000, o: 1, h: 2, l: 0.5, c: 1.5, v: 100 },
      { t: 1700086400000, o: 1.5, h: 2.5, l: 1, c: 2, v: 200 },
    ];
    const path = await writeBars(root, "1d", "SPY", bars);
    expect(await readBars(root, "1d", "SPY")).toEqual(bars);
    const [agg] = await query<{ n: number }>(`SELECT count(*)::INT AS n FROM read_parquet('${path}')`);
    expect(agg!.n).toBe(2);
  });
});
