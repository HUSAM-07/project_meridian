import { describe, expect, it } from "vitest";
import { gbmBars, mulberry32 } from "@meridian/quant";
import { runExperiment } from "../src/experiment.js";

describe("S/R experiment", () => {
  it("finds no significant edge on a random walk (look-ahead canary)", () => {
    const r = runExperiment(gbmBars({ rng: mulberry32(99), days: 1500 }), { randomSeeds: 5 });
    expect(r.detected.events).toBeGreaterThan(30);
    expect(Math.abs(r.edge)).toBeLessThan(0.12);
  });
});
