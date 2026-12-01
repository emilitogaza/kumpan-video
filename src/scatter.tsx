import React from "react";
import { interpolateColors } from "remotion";
import { a, c, label, Pill, prog, range, rise, Ripple, spr } from "./brand";

// Dots with a fitted line and r computed from the visible dots.
export type ScatterVisual = {
  type: "scatter";
  x: string;
  y: string;
  x2?: string;
  y2?: string;
  simulated?: boolean;
  min?: [number | null, number | null]; // x and y axis floors; null keeps 0 (or the round number under a negative minimum)
  points: { x: number; y: number; label?: string; to?: [number, number] }[];
  steps: { fit?: true; hide?: number[]; show?: number[]; mark?: number[]; to?: true; cut?: number; note?: string }[];
};

type Box = { x: number; y: number; w: number; h: number };
type Scale = { x0: number; x1: number; y0: number; y1: number };
type State = { x: number[]; y: number[]; hidden: boolean[]; mark: boolean[]; fit: boolean; cut?: number; titles: [string, string] };

const DOT = 22;
const HALO = 3;
const TICK = 22;
const TAG = 22;
const R_PILL = 26;
const NOTE = 28;
const textW = (s: string, size: number) => s.length * size * 0.64;

// A round top for an axis. Finer steps than the chart's niceMax, so the dots fill the card, and the middle
// gridline still lands on a round number.
const nice = (v: number) => {
  const mag = 10 ** Math.floor(Math.log10(v || 1));
  return ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((f) => f * mag >= v - 1e-9) ?? 10) * mag;
};
// A floor lifts the axis off 0, so dots far from it fill the card; the top is then the floor plus a round span.
const axis = (vs: number[], floor?: number | null) => {
  const lo = Math.min(...vs);
  if (floor != null) {
    const v0 = Math.min(floor, lo);
    return [v0, v0 + Math.max(1e-9, nice(Math.max(...vs) - v0))];
  }
  const v0 = lo < 0 ? -nice(-lo) : 0;
  return [v0, Math.max(v0 + 1e-9, nice(Math.max(...vs)))];
};
const fmt = (v: number) => Number(v.toPrecision(6)).toLocaleString("en-US", { maximumFractionDigits: 2 });
const rText = (r: number) => `r = ${r < -0.005 ? "−" : ""}${Math.abs(r).toFixed(2)}`;

// Least squares through the points, and Pearson's r.
const fitOf = (xs: number[], ys: number[]) => {
  const n = xs.length;
  if (n < 2) return undefined;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  if (!sxx) return undefined;
  const b = sxy / sxx;
  return { b, a: my - b * mx, r: syy ? sxy / Math.sqrt(sxx * syy) : 0, lo: Math.min(...xs), hi: Math.max(...xs) };
};

const overlap = (p: Box, q: Box) => Math.max(0, Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x)) * Math.max(0, Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y));
const outside = (p: Box, b: Box) => p.w * p.h - overlap(p, b);
// Of the spots (best first), the first that stays in bounds and clear of everything, else the one that overlaps least.
const place = (spots: Box[], bounds: Box, avoid: Box[]) => {
  const cost = (s: Box) => Math.round(4 * outside(s, bounds) + avoid.reduce((sum, o) => sum + overlap(s, o), 0));
  return spots.reduce((best, s) => (cost(s) < cost(best) ? s : best));
};
// Offsets for a w by h box beside a point, nearest first: right and left (also nudged up and down), above,
// below and the corners, then the same again further out.
const around = (w: number, h: number, g: number, rings = [0, 22, 50]) =>
  rings.map((d) => g + d).flatMap((d) => [
    { x: d, y: -h / 2 },
    { x: -d - w, y: -h / 2 },
    { x: d, y: -h / 2 + h * 0.55 },
    { x: d, y: -h / 2 - h * 0.55 },
    { x: -d - w, y: -h / 2 + h * 0.55 },
    { x: -d - w, y: -h / 2 - h * 0.55 },
    { x: -w / 2, y: -d - h },
    { x: -w / 2, y: d },
    { x: d - 8, y: -d - h + 8 },
    { x: -d - w + 8, y: -d - h + 8 },
    { x: d - 8, y: d - 8 },
    { x: -d - w + 8, y: d - 8 },
  ]);

// The states after each step, starting with the one the slide opens on.
const states = (v: ScatterVisual) => {
  const first: State = { x: v.points.map((p) => p.x), y: v.points.map((p) => p.y), hidden: v.points.map(() => false), mark: v.points.map(() => false), fit: false, titles: [v.x, v.y] };
  const out = [first];
  for (const step of v.steps) {
    const s = out[out.length - 1];
    const next: State = { ...s, hidden: [...s.hidden], mark: [...s.mark] };
    for (const i of step.hide ?? []) next.hidden[i] = true;
    for (const i of step.show ?? []) next.hidden[i] = false;
    if (step.cut !== undefined) {
      next.cut = step.cut;
      for (const i of range(v.points.length)) if (s.x[i] + s.y[i] < step.cut) next.hidden[i] = true;
    }
    if (step.to) {
      next.x = v.points.map((p, i) => p.to?.[0] ?? s.x[i]);
      next.y = v.points.map((p, i) => p.to?.[1] ?? s.y[i]);
      next.titles = [v.x2 ?? s.titles[0], v.y2 ?? s.titles[1]];
    }
    if (step.mark) next.mark = v.points.map((_, i) => step.mark!.includes(i));
    if (step.fit) next.fit = true;
    out.push(next);
  }
  return out;
};

// A white chart card of dots. Each reveal applies one step: hide or show dots, sweep a cut across, move the
// dots to new values, mark some purple, fit a line. The line and its r always come from the visible dots.
export const Scatter: React.FC<{ visual: ScatterVisual; t: number; at: (k: number) => number; width: number }> = ({ visual, t, at, width }) => {
  const { points, steps } = visual;
  const n = points.length;
  const S = states(visual);
  const W = Math.min(width, 1200);
  const H = Math.round(Math.min(620, W * 0.74));
  const scales: Scale[] = S.map((s) => {
    const [x0, x1] = axis(s.x, visual.min?.[0]);
    const [y0, y1] = axis(s.y, visual.min?.[1]);
    return { x0, x1, y0, y1 };
  });
  const ticks = (sc: Scale) => ({ x: [0, 0.5, 1].map((f) => fmt(sc.x0 + f * (sc.x1 - sc.x0))), y: [0, 0.5, 1].map((f) => fmt(sc.y0 + f * (sc.y1 - sc.y0))) });
  const tickW = Math.max(...scales.flatMap((sc) => ticks(sc).y.map((s) => textW(s, TICK))));
  const pad = { l: 36 + 14 + 18 + tickW + 18, r: 44, t: 84, b: 104 };
  const L = pad.l, R = W - pad.r, T = pad.t, B = H - pad.b;
  const card: Box = { x: 14, y: 14, w: W - 28, h: H - 28 };
  const bounds: Box = { x: 64, y: 30, w: W - 64 - 34, h: B + 4 - 30 }; // labels stay off the axis titles and the x ticks, and clear of the card's edge

  // Everything in pixels, per state.
  const geo = S.map((s, k) => {
    const sc = scales[k];
    const px = (v: number) => L + ((v - sc.x0) / (sc.x1 - sc.x0)) * (R - L);
    const py = (v: number) => B - ((v - sc.y0) / (sc.y1 - sc.y0)) * (B - T);
    const X = s.x.map(px);
    const Y = s.y.map(py);
    const dots = range(n).map((i) => ({ x: X[i] - DOT / 2 - 4, y: Y[i] - DOT / 2 - 4, w: DOT + 8, h: DOT + 8 }));
    // The line over the visible dots' x range, cut short where it would leave the plot.
    const shown = range(n).filter((i) => !s.hidden[i]);
    const f = fitOf(shown.map((i) => s.x[i]), shown.map((i) => s.y[i]));
    let line = { x1: L, y1: (T + B) / 2, x2: R, y2: (T + B) / 2, r: 0 };
    if (f) {
      let [u1, u2] = [f.lo, f.hi];
      if (f.b) {
        const ends = [(sc.y0 - f.a) / f.b, (sc.y1 - f.a) / f.b].sort((p, q) => p - q);
        u1 = Math.max(u1, ends[0]);
        u2 = Math.min(u2, ends[1]);
      }
      line = { x1: px(u1), y1: py(f.a + f.b * u1), x2: px(u2), y2: py(f.a + f.b * u2), r: f.r };
    }
    // Labels beside their dots, clear of the other dots, the tick labels and, once it's on, the line.
    const along = range(31).map((j) => ({ x: line.x1 + ((line.x2 - line.x1) * j) / 30 - 4, y: line.y1 + ((line.y2 - line.y1) * j) / 30 - 4, w: 8, h: 8 }));
    const tk = ticks(sc);
    const fixed = [
      ...[0, 0.5, 1].map((f, j) => ({ x: L - 18 - textW(tk.y[j], TICK), y: B - f * (B - T) - 14, w: textW(tk.y[j], TICK), h: 28 })),
      ...[0, 0.5, 1].map((f, j) => ({ x: L + f * (R - L) - textW(tk.x[j], TICK) / 2, y: B + 18, w: textW(tk.x[j], TICK), h: 30 })),
      ...(visual.simulated ? [{ x: W - 200, y: 14, w: 186, h: 60 }] : []),
    ];
    const tags: Record<number, Box> = {};
    for (const i of range(n)) {
      const text = points[i].label;
      if (!text) continue;
      const w = textW(text, TAG), h = TAG * 1.1;
      const spots = around(w, h, DOT / 2 + 8).map((p) => ({ x: X[i] + p.x, y: Y[i] + p.y, w, h }));
      // Other labels count with a margin, so two labels never stack into one block that reads as a single name.
      const others = Object.values(tags).map((o) => ({ x: o.x - 16, y: o.y - 18, w: o.w + 32, h: o.h + 36 }));
      tags[i] = place(spots, bounds, [...dots.filter((_, j) => j !== i), ...fixed, ...others, ...(s.fit ? along : [])]);
    }
    // The r pill sits by the line's right end, clear of the dots, the labels and the line itself.
    const pw = textW(rText(-line.r), R_PILL) + 1.5 * R_PILL, ph = R_PILL * 1.15 + 0.8 * R_PILL;
    const pill = place(
      [...around(pw, ph, 22).map((p) => ({ x: line.x2 + p.x, y: line.y2 + p.y, w: pw, h: ph })), { x: L, y: 16, w: pw, h: ph }], // else up in the top left corner
      card,
      [...dots.filter((_, i) => !s.hidden[i]), ...fixed, ...Object.values(tags), ...along], // it may cover a faint hidden ring
    );
    return { X, Y, line, tags, pill: { x: pill.x - line.x2, y: pill.y - line.y2 } };
  });

  // When each part of step k happens: shown or hidden dots first, then the cut, the move, the fit and the note.
  const timing = steps.map((step, k) => {
    const vis = at(k);
    const move = vis + (step.hide || step.show ? 0.5 : 0) + (step.cut !== undefined ? 1.1 : 0); // the fit springs while the cut finishes
    const fit = move + (step.to ? 1 : 0);
    const changed = S[k + 1].fit && (!S[k].fit || Math.abs(geo[k + 1].line.r - geo[k].line.r) > 0.005 || step.to);
    return { vis, move, fit, note: fit + (changed ? 0.5 : 0) };
  });
  // A value that steps from state to state, each change weighted by how far along step k is.
  const blend = (get: (s: number) => number, w: (k: number) => number) => {
    let v = get(0);
    for (const k of range(steps.length)) {
      const d = get(k + 1) - get(k);
      if (d) v += d * w(k);
    }
    return v;
  };
  // How much of state s's axes are on screen while they move over, for crossfading tick labels and titles.
  // Only a step with `to` changes them, so only those states draw axes.
  const moved = (k: number) => Math.min(1, spr(t, timing[k].move, 22));
  const movers = range(steps.length).filter((k) => steps[k].to);
  const axesOf = [0, ...movers.map((k) => k + 1)];
  const stage = (j: number) => Math.max(0, Math.min(1, (j ? moved(movers[j - 1]) : 1) - (j < movers.length ? moved(movers[j]) : 0)));

  // The cut sweeps across from the bottom left corner. A dot fades as the line passes it.
  const SWEEP = 1.4;
  const cutStep = steps.findIndex((s) => s.cut !== undefined);
  const lo = (k: number) => scales[k].x0 + scales[k].y0;
  const passed = (k: number, i: number) => {
    const cut = steps[k].cut!;
    const f = (S[k].x[i] + S[k].y[i] - lo(k)) / (cut - lo(k));
    return Math.min(1, spr(t, timing[k].vis + 0.2 + SWEEP * Math.max(0, f), 26));
  };
  const hiddenAt = (i: number) => blend((s) => +S[s].hidden[i], (k) => (steps[k].cut !== undefined && !S[k].hidden[i] && S[k + 1].hidden[i] && !steps[k].hide?.includes(i) ? passed(k, i) : Math.min(1, spr(t, timing[k].vis, 26))));

  const onStep = steps.findIndex((s) => s.fit);
  const draw = onStep < 0 ? 0 : prog(t, timing[onStep].fit, 1);
  const fitW = (k: number) => spr(t, timing[k].fit, 20);
  const line = {
    x1: blend((s) => geo[s].line.x1, fitW),
    y1: blend((s) => geo[s].line.y1, fitW),
    x2: blend((s) => geo[s].line.x2, fitW),
    y2: blend((s) => geo[s].line.y2, fitW),
  };
  const r = blend((s) => (S[s].fit ? geo[s].line.r : 0), (k) => prog(t, timing[k].fit, k === onStep ? 1 : 0.8));
  const tip = { x: line.x1 + (line.x2 - line.x1) * draw, y: line.y1 + (line.y2 - line.y1) * draw };
  const off = { x: blend((s) => geo[s].pill.x, fitW), y: blend((s) => geo[s].pill.y, fitW) };

  const note = range(steps.length).filter((k) => steps[k].note && t >= timing[k].note).pop();
  // A note fades as soon as the next step with a note starts, not only when that note lands.
  const next = note === undefined ? -1 : range(steps.length).find((k) => k > note && steps[k].note) ?? -1;
  const leave = next < 0 ? 0 : prog(t, timing[next].vis, 0.3);
  const hasNote = steps.some((s) => s.note);
  const order = range(n).sort((p, q) => points[p].x - points[q].x);
  const axisTitle = (s: number, j: 0 | 1) => S[s].titles[j];
  const titleSize = (text: string, room: number) => Math.min(24, Math.floor(room / (text.length * 0.64)));

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 24 }}>
      <div style={{ position: "relative", width: W, height: H, borderRadius: 36, background: c.white, ...rise(t, 0.3, 64) }}>
        <svg width={W} height={H} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          {[0, 0.5, 1].map((f) => (
            <g key={f} stroke={c.ghost} strokeWidth={3} strokeDasharray="2 10" strokeLinecap="round">
              <line x1={L} x2={R} y1={B - f * (B - T)} y2={B - f * (B - T)} />
              <line x1={L + f * (R - L)} x2={L + f * (R - L)} y1={T} y2={B} />
            </g>
          ))}
          {axesOf.map((s, j) => {
            const o = stage(j);
            if (o < 0.01) return null;
            const tk = ticks(scales[s]);
            const xt = axisTitle(s, 0), yt = axisTitle(s, 1);
            return (
              <g key={s} opacity={o} style={{ ...label, fontSize: TICK }}>
                {[0, 0.5, 1].map((f, j) => (
                  <React.Fragment key={f}>
                    <text x={L - 18} y={B - f * (B - T) + 8} textAnchor="end" fill={c.body}>
                      {tk.y[j]}
                    </text>
                    <text x={L + f * (R - L)} y={B + 40} textAnchor="middle" fill={c.body}>
                      {tk.x[j]}
                    </text>
                  </React.Fragment>
                ))}
                <text x={(L + R) / 2} y={H - 26} textAnchor="middle" fill={c.ink} style={{ fontSize: titleSize(xt, R - L + 60) }}>
                  {xt}
                </text>
                <text transform={`translate(42 ${(T + B) / 2}) rotate(-90)`} textAnchor="middle" fill={c.ink} style={{ fontSize: titleSize(yt, B - T + 30) }}>
                  {yt}
                </text>
              </g>
            );
          })}
          {cutStep >= 0 &&
            (() => {
              const k = cutStep;
              const sc = scales[k];
              const cut = steps[k].cut!;
              const sweep = Math.min(1, Math.max(0, (t - timing[k].vis - 0.2) / SWEEP));
              if (t < timing[k].vis) return null;
              const cNow = lo(k) + (cut - lo(k)) * sweep;
              const u1 = Math.max(sc.x0, cNow - sc.y1), u2 = Math.min(sc.x1, cNow - sc.y0);
              if (u2 <= u1) return null;
              const px = (v: number) => L + ((v - sc.x0) / (sc.x1 - sc.x0)) * (R - L);
              const py = (v: number) => B - ((v - sc.y0) / (sc.y1 - sc.y0)) * (B - T);
              return <line x1={px(u1)} y1={py(cNow - u1)} x2={px(u2)} y2={py(cNow - u2)} stroke={a.brand} strokeWidth={4} strokeDasharray="12 14" strokeLinecap="round" opacity={prog(t, timing[k].vis, 0.3)} />;
            })()}
          {draw > 0 && <path d={`M${line.x1} ${line.y1} L${line.x2} ${line.y2}`} stroke={a.brand} strokeWidth={5} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} />}
        </svg>
        {order.map((i, rank) => {
          const pop = spr(t, 0.6 + rank * 0.03, 18);
          const go = (k: number) => Math.min(1.2, spr(t, timing[k].move + i * 0.02, 22));
          const x = blend((s) => geo[s].X[i], go);
          const y = blend((s) => geo[s].Y[i], go);
          const h = Math.max(0, Math.min(1, hiddenAt(i)));
          const m = Math.max(0, Math.min(1, blend((s) => +S[s].mark[i], (k) => spr(t, timing[k].vis, 30))));
          const bump = Math.sin(Math.PI * h);
          const tag = points[i].label;
          const slide = (k: number) => (steps[k].to ? go(k) : spr(t, timing[k].fit, 22));
          const box = tag && { x: blend((s) => geo[s].tags[i].x, slide), y: blend((s) => geo[s].tags[i].y, slide) };
          return (
            <React.Fragment key={i}>
              {range(steps.length)
                .filter((k) => steps[k].mark?.includes(i) && !S[k].mark[i])
                .map((k) => (
                  <Ripple key={k} t={t} at={timing[k].vis} x={x} y={y} r={40} />
                ))}
              {/* A white halo keeps dots that sit on top of each other apart. Hidden, only a grey ring is left. */}
              <div
                style={{
                  position: "absolute",
                  left: x - DOT / 2 - HALO,
                  top: y - DOT / 2 - HALO - 10 * bump,
                  width: DOT + 2 * HALO,
                  height: DOT + 2 * HALO,
                  borderRadius: "50%",
                  background: `rgba(255,255,255,${1 - h})`,
                  scale: pop * (1 + 0.25 * Math.sin(Math.PI * Math.min(1, m))),
                  filter: bump > 0.05 ? `blur(${3 * bump}px)` : undefined,
                }}
              >
                <div style={{ position: "absolute", inset: HALO, borderRadius: "50%", border: `3px solid ${c.ghost}`, opacity: h }} />
                <div style={{ position: "absolute", inset: HALO, borderRadius: "50%", background: interpolateColors(m, [0, 1], [a.lilac, a.brand]), opacity: 1 - h }} />
              </div>
              {box && (
                <div style={{ position: "absolute", left: box.x, top: box.y, ...label, fontSize: TAG, lineHeight: 1.25, whiteSpace: "nowrap", color: interpolateColors(m, [0, 1], [c.body, c.ink]), opacity: Math.min(1, pop) * (1 - 0.6 * h) }}>{tag}</div>
              )}
            </React.Fragment>
          );
        })}
        {draw > 0 && (
          <div style={{ position: "absolute", left: tip.x + off.x, top: tip.y + off.y, scale: spr(t, timing[onStep].fit + 0.1), transformOrigin: "left center" }}>
            <Pill bg={a.brand} size={R_PILL} style={{ color: c.white }}>
              {rText(r)}
            </Pill>
          </div>
        )}
        {visual.simulated && (
          <div style={{ position: "absolute", right: 24, top: 22, ...rise(t, 0.5, 16) }}>
            <Pill bg={c.muted} size={20} style={{ color: c.body }}>
              Simulation
            </Pill>
          </div>
        )}
      </div>
      {hasNote && (
        <div style={{ height: NOTE * 1.15 + 0.8 * NOTE, display: "flex", justifyContent: "center" }}>
          {note !== undefined && (
            <div key={note} style={{ scale: spr(t, timing[note].note), opacity: 1 - leave }}>
              <Pill bg={a.brand} size={NOTE} style={{ color: c.white }}>
                {steps[note].note}
              </Pill>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
