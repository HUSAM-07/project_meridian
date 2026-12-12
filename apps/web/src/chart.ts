import type { Bar, Level } from "./types";

const INK = "#d8e1e3", SOFT = "#9a9ea1", FAINT = "#6a6d70", GRID = "#1d1d20", PANEL = "#141416", GROUND = "#0c0c0e";
const MONO = '"Geist Mono", ui-monospace, monospace';
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Daily candles with support/resistance lines and a dashed last-price line. Up days are filled,
 * down days hollow, so direction reads without colour. Sized from clientWidth/Height.
 */
export function drawCandles(cv: HTMLCanvasElement, bars: Bar[], levels: Level[]): void {
  const ctx = cv.getContext("2d");
  if (!ctx || bars.length === 0) return;
  const W = cv.clientWidth, H = cv.clientHeight, r = devicePixelRatio || 1;
  cv.width = Math.round(W * r);
  cv.height = Math.round(H * r);
  ctx.setTransform(r, 0, 0, r, 0, 0);
  ctx.clearRect(0, 0, W, H);

  const right = 76, top = 14, bottom = 26, left = 12;
  const last = bars[bars.length - 1]!;
  let lo = Math.min(...bars.map((b) => b.l)), hi = Math.max(...bars.map((b) => b.h));
  const pad = (hi - lo) * 0.06;
  lo -= pad;
  hi += pad;
  const y = (v: number) => top + ((hi - v) / (hi - lo)) * (H - top - bottom);
  const step = (W - right - left) / bars.length;
  const xAt = (i: number) => left + i * step + step / 2;

  // grid + right axis
  ctx.font = `11px ${MONO}`;
  ctx.textAlign = "right";
  ctx.lineWidth = 1;
  for (let k = 0; k < 5; k++) {
    const v = lo + ((hi - lo) * (k + 0.5)) / 5, yy = Math.round(y(v)) + 0.5;
    ctx.strokeStyle = GRID;
    ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W - right + 6, yy); ctx.stroke();
    ctx.fillStyle = FAINT;
    ctx.fillText(v.toFixed(2), W - 10, yy + 4);
  }

  // month ticks along the bottom
  ctx.textAlign = "center";
  let prevMonth = -1;
  bars.forEach((b, i) => {
    const m = new Date(b.t).getUTCMonth();
    if (m !== prevMonth && i > 2) {
      ctx.fillStyle = FAINT;
      ctx.fillText(MONTHS[m]!, xAt(i), H - 8);
    }
    prevMonth = m;
  });

  // levels: solid hairlines, labelled on the axis side
  for (const l of levels) {
    if (l.price < lo || l.price > hi) continue;
    const yy = Math.round(y(l.price)) + 0.5;
    ctx.strokeStyle = l.kind === "resistance" ? "#46484a" : "#3a3b3e";
    ctx.setLineDash(l.kind === "resistance" ? [] : [6, 3]);
    ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W - right, yy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = "left";
    ctx.fillStyle = l.kind === "resistance" ? SOFT : FAINT;
    ctx.fillText(`${l.kind === "resistance" ? "R" : "S"} ${l.price.toFixed(2)}`, left + 2, yy - 4);
    ctx.textAlign = "right";
  }

  // candles
  const w = Math.max(1, Math.min(9, step * 0.6));
  bars.forEach((b, i) => {
    const x = Math.round(xAt(i)) + 0.5, up = b.c >= b.o;
    ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.moveTo(x, y(b.h)); ctx.lineTo(x, y(b.l)); ctx.stroke();
    const t = Math.round(y(Math.max(b.o, b.c))), hgt = Math.max(1, Math.round(Math.abs(y(b.o) - y(b.c))));
    const bx = Math.round(x - w / 2);
    if (up || w < 3) {
      ctx.fillStyle = INK;
      ctx.fillRect(bx, t, Math.round(w), hgt);
    } else {
      ctx.fillStyle = PANEL;
      ctx.fillRect(bx + 0.5, t + 0.5, Math.round(w) - 1, hgt - 1);
      ctx.strokeRect(bx + 0.5, t + 0.5, Math.round(w) - 1, hgt - 1);
    }
  });

  // last price: dashed line + light pill on the axis
  const ly = Math.round(y(last.c)) + 0.5;
  ctx.setLineDash([2, 3]);
  ctx.strokeStyle = SOFT;
  ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(W - right, ly); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#e6ecee";
  ctx.fillRect(W - right + 4, ly - 9, right - 8, 18);
  ctx.fillStyle = GROUND;
  ctx.font = `500 11px ${MONO}`;
  ctx.textAlign = "center";
  ctx.fillText(last.c.toFixed(2), W - right / 2, ly + 4);
}
