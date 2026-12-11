/**
 * Ordinary least squares via the normal equations: beta = (X'X)^-1 X'y.
 * Fine for the small k (a handful of regressors) used in MERIDIAN.
 * Standard errors assume homoskedastic, uncorrelated errors; see the learning
 * notes for why that is optimistic with financial data.
 */
import { studentTCdf } from "./stats.js";

export interface OlsResult {
  beta: number[];
  se: number[];
  t: number[];
  p: number[];
  r2: number;
  residuals: number[];
  df: number;
}

function invert(m: number[][]): number[][] {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[piv]![col]!)) piv = r;
    if (Math.abs(a[piv]![col]!) < 1e-12) throw new Error("ols: singular matrix (collinear regressors?)");
    [a[col], a[piv]] = [a[piv]!, a[col]!];
    const d = a[col]![col]!;
    for (let j = 0; j < 2 * n; j++) a[col]![j]! /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r]![col]!;
      for (let j = 0; j < 2 * n; j++) a[r]![j]! -= f * a[col]![j]!;
    }
  }
  return a.map((row) => row.slice(n));
}

/** @param X rows of regressors (without the constant); an intercept column is prepended when `intercept` is true. */
export function ols(X: readonly (readonly number[])[], y: readonly number[], intercept = true): OlsResult {
  const rows = X.map((r) => (intercept ? [1, ...r] : [...r]));
  const n = rows.length;
  const k = rows[0]!.length;
  const xtx = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const xty = new Array<number>(k).fill(0);
  for (let i = 0; i < n; i++) {
    const r = rows[i]!;
    for (let a = 0; a < k; a++) {
      xty[a]! += r[a]! * y[i]!;
      for (let b = 0; b < k; b++) xtx[a]![b]! += r[a]! * r[b]!;
    }
  }
  const inv = invert(xtx);
  const beta = inv.map((row) => row.reduce((s, v, j) => s + v * xty[j]!, 0));
  const residuals = rows.map((r, i) => y[i]! - r.reduce((s, v, j) => s + v * beta[j]!, 0));
  const df = n - k;
  const sse = residuals.reduce((s, e) => s + e * e, 0);
  const sigma2 = sse / df;
  const ym = y.reduce((s, v) => s + v, 0) / n;
  const sst = y.reduce((s, v) => s + (v - ym) ** 2, 0);
  const se = inv.map((row, j) => Math.sqrt(sigma2 * row[j]!));
  const t = beta.map((b, j) => b / se[j]!);
  const p = t.map((tv) => 2 * (1 - studentTCdf(Math.abs(tv), df)));
  return { beta, se, t, p, r2: 1 - sse / sst, residuals, df };
}
