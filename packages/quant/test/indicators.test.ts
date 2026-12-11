import { describe, expect, it } from "vitest";
import { atr, bollinger, ema, rsi, sma, trueRange, vwap, type Bar } from "../src/index.js";

const bar = (o: number, h: number, l: number, c: number, v = 1): Bar => ({ t: 0, o, h, l, c, v });

describe("moving averages", () => {
  it("SMA", () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([NaN, NaN, 2, 3, 4]);
  });
  it("EMA seeds with SMA then applies alpha = 2/(n+1)", () => {
    const e = ema([1, 2, 3, 4], 3);
    expect(e[2]).toBe(2);
    expect(e[3]).toBeCloseTo(0.5 * 4 + 0.5 * 2, 12);
  });
});

describe("true range / ATR", () => {
  it("TR includes gaps from the previous close", () => {
    const tr = trueRange([bar(10, 11, 9, 10), bar(13, 14, 12.5, 13)]);
    expect(tr).toEqual([2, 4]); // gap up: |14 - 10| = 4 beats 14 - 12.5
  });
  it("ATR of a constant-range series equals that range", () => {
    const bars = Array.from({ length: 30 }, () => bar(100, 101, 99, 100));
    const a = atr(bars, 14);
    expect(Number.isNaN(a[13]!)).toBe(true);
    expect(a[14]).toBeCloseTo(2, 12);
    expect(a[29]).toBeCloseTo(2, 12);
  });
});

describe("RSI (Wilder)", () => {
  // Worked example from the StockCharts ChartSchool RSI article (14 periods).
  const closes = [
    44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931,
    46.0328, 45.614, 46.282, 46.282, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439, 46.2122,
  ];
  it("matches the published values", () => {
    const r = rsi(closes, 14);
    expect(Number.isNaN(r[13]!)).toBe(true);
    expect(r[14]).toBeCloseTo(70.53, 1);
    expect(r[15]).toBeCloseTo(66.32, 1);
    expect(r[16]).toBeCloseTo(66.55, 1);
  });
  it("is 100 for a series that only rises", () => {
    const r = rsi(Array.from({ length: 20 }, (_, i) => i), 14);
    expect(r[19]).toBe(100);
  });
});

describe("Bollinger / VWAP", () => {
  it("bands collapse on a flat series", () => {
    const b = bollinger(new Array(25).fill(50), 20, 2);
    expect(b.upper[24]).toBe(50);
    expect(b.lower[24]).toBe(50);
  });
  it("VWAP weights typical price by volume", () => {
    const v = vwap([bar(0, 3, 0, 3, 1), bar(0, 6, 3, 6, 3)]); // tp = 2 and 5
    expect(v[1]).toBeCloseTo((2 * 1 + 5 * 3) / 4, 12);
  });
});
