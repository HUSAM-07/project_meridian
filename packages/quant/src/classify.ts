/**
 * Binary classification tools for walk-forward prediction (Module 5 / R3).
 */
import { normalCdf } from "./stats.js";

/** Solve A x = b (small dense system) by Gaussian elimination with partial pivoting. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let k = c; k <= n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  return M.map((row, i) => row[n]! / row[i]!);
}

const sigmoid = (z: number) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

/**
 * Logistic regression P(y=1|x) = σ(b0 + b·x), fitted by Newton's method (IRLS). A small ridge
 * penalty λ‖b‖² (not on the intercept) keeps it finite when the classes separate perfectly, which
 * happens easily with ~40 training events.
 */
export function logisticRegression(X: readonly (readonly number[])[], y: readonly number[], lambda = 1e-3, iters = 50) {
  const p = (X[0]?.length ?? 0) + 1;
  const rows = X.map((x) => [1, ...x]);
  let w = new Array<number>(p).fill(0);
  for (let it = 0; it < iters; it++) {
    const H = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const g = new Array<number>(p).fill(0);
    rows.forEach((r, i) => {
      const mu = sigmoid(r.reduce((s, v, j) => s + v * w[j]!, 0));
      const s = mu * (1 - mu);
      for (let a = 0; a < p; a++) {
        g[a]! += (y[i]! - mu) * r[a]!;
        for (let b = 0; b < p; b++) H[a]![b]! += s * r[a]! * r[b]!;
      }
    });
    for (let a = 1; a < p; a++) {
      g[a]! -= 2 * lambda * w[a]!;
      H[a]![a]! += 2 * lambda;
    }
    H[0]![0]! += 1e-9;
    const step = solve(H, g);
    w = w.map((v, j) => v + step[j]!);
    if (Math.max(...step.map(Math.abs)) < 1e-10) break;
  }
  return { weights: w, predict: (x: readonly number[]) => sigmoid(w[0]! + x.reduce((s, v, j) => s + v * w[j + 1]!, 0)) };
}

/** Wilson score interval for a binomial proportion k/n (better than ±1.96·√(p(1−p)/n) near 0 or 1). */
export function wilsonInterval(k: number, n: number, z = 1.959963984540054): [number, number] {
  if (n === 0) return [NaN, NaN];
  const ph = k / n;
  const denom = 1 + (z * z) / n;
  const center = (ph + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((ph * (1 - ph)) / n + (z * z) / (4 * n * n))) / denom;
  return [center - half, center + half];
}

/** One-sided z-test that k/n exceeds p0 (normal approximation, used for the pooled summaries). */
export function proportionAbove(k: number, n: number, p0: number): number {
  const z = (k / n - p0) / Math.sqrt((p0 * (1 - p0)) / n);
  return 1 - normalCdf(z);
}
