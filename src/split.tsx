import type React from "react";
import { interpolateColors } from "remotion";
import { a, c, label, Pill, prog, rise, spr } from "./brand";

// Simpson's paradox as bars: pooled rates that flip once split by group.
export type SplitVisual = {
  type: "split";
  names: [string, string];
  unit?: string;
  by?: string;
  count?: string;
  groups: { label: string; counts: [[number, number], [number, number]] }[];
};

// Roughly how wide a line of Zalando Sans SemiExpanded is, so the layout is worked out before anything is drawn.
const est = (s: string, size: number) => s.length * size * 0.58;
const rate = ([hits, total]: [number, number]) => (total ? hits / total : 0);
// Which side is ahead: 0, 1 or -1 for a tie.
const ahead = (r: number[]) => (r[0] > r[1] ? 0 : r[1] > r[0] ? 1 : -1);

// Two contenders in two columns on a white card, a row per group under them. At the first reveal a thick bar per
// contender grows to its pooled rate and the higher one turns purple. At the second the totals fold into thin bars
// at the top and the groups drop in below, each pair lighting its own winner, so the purple swaps sides; a pill
// counts the groups that flipped. At the third every group bar takes a count chip and a thickness that matches its
// share of that contender's cases, and the totals turn into stacked strips of those shares, the heaviest purple.
// Rates come from the counts, so the screen can't disagree with the data.
export const Split: React.FC<{ visual: SplitVisual; t: number; at: (k: number) => number; width: number }> = ({ visual, t, at, width }) => {
  const { names, groups } = visual;
  const n = groups.length;
  const unit = visual.unit ?? "%";
  const fmt = (r: number) => `${Math.round(r * 100)}${unit}`;
  const rates = groups.map((g) => g.counts.map(rate));
  const sums = [0, 1].map((j) => [0, 1].map((k) => groups.reduce((s, g) => s + g.counts[j][k], 0)) as [number, number]);
  const total = sums.map(rate);
  const best = ahead(total);
  const flips = best < 0 ? 0 : rates.filter((r) => ahead(r) === 1 - best).length;
  const note = flips === 0 ? undefined : flips === n ? "Flipped in every group" : `Flipped in ${flips} of ${n} groups`;
  const share = [0, 1].map((j) => groups.map((g) => (sums[j][1] ? g.counts[j][1] / sums[j][1] : 0)));
  const maxShare = Math.max(...share.flat(), 1e-9);
  const weight = `thicker bar = more ${visual.count ?? "cases"}`;
  const caption = [visual.by, weight];

  // Across: group labels (wrapped at spaces when narrow), then a column per contender. Each column holds a bar up
  // to BW long and room after it for the rate (and, at the third reveal, the count chip under it).
  const W = Math.min(width, 1300);
  const pad = 32;
  const gap = 24;
  const inner = W - 2 * pad;
  const word = Math.max(...groups.flatMap((g) => g.label.split(" ").map((w) => est(w, 24))));
  const whole = Math.max(...groups.map((g) => est(g.label, 24)));
  const labelW = Math.ceil(whole <= inner * 0.2 ? whole : word);
  const CW = (inner - labelW - 2 * gap) / 2;
  const reserve = 14 + Math.max(...rates.flat().map((r) => est(fmt(r), 24)), ...groups.flatMap((g) => g.counts.map(([, m]) => est(m.toLocaleString("en-US"), 20) + 26)));
  const BW = CW - reserve;
  const colX = (j: number) => pad + labelW + gap + j * (CW + gap);

  // Down: names, the totals strip, the rows, then the caption and the pill (side by side when they fit).
  const full = caption.filter(Boolean).join(" · ");
  const pillW = note ? est(note, 24) + 36 : 0;
  const oneLine = !note || est(full, 22) + 32 + pillW <= inner;
  const footH = note ? (oneLine ? 48 : 30 + 12 + 48) : 30;
  const yStrip = pad + 52;
  // Under the strip: room for the labels of segments too narrow to hold their own.
  const yLead = yStrip + 40 + 14;
  const yRows = yLead + 3 + 20 + 8;
  const rowGap = 12;
  const fixed = yRows + 24 + footH + pad;
  const R = Math.max(50, Math.min(120, (720 - fixed - (n - 1) * rowGap) / n));
  const rowY = (i: number) => yRows + i * (R + rowGap);
  const yFoot = rowY(n) - rowGap + 24;
  const H = yFoot + footH + pad;
  const base = Math.min(44, R * 0.7);

  // Reveal 0: the totals grow as two long bars, one above the other with the names over them, in the middle of the
  // card. Reveal 1 folds them into thin bars at the top of their columns, the names becoming the column heads.
  const fold = spr(t, at(1), 30);
  const lerp = (from: number, to: number) => from + (to - from) * fold;
  const block = 2 * (34 + 10 + 104) + 28;
  const top0 = (j: number) => (H - block) / 2 + j * (34 + 10 + 104 + 28);
  const gone = prog(t, at(2) + 0.3, 0.4);
  const rowAt = (i: number) => at(1) + 0.15 + i * 0.12;
  const pillAt = rowAt(n) + 0.3;
  const abs = (style: React.CSSProperties): React.CSSProperties => ({ position: "absolute", ...style });
  const mid = (y: number): React.CSSProperties => ({ top: y, translate: "0 -50%" });

  return (
    <div style={{ position: "relative", width: W, height: H, borderRadius: 36, background: c.white, ...rise(t, Math.min(at(0), 0.3), 64) }}>
      {[0, 1].map((j) => {
        const grow = Math.min(1, spr(t, at(0) + 0.1 + j * 0.1, 26));
        const win = best === j ? Math.min(1, spr(t, at(0) + 0.7, 30)) : 0;
        const text = fmt(total[j]);
        // Where the number sits in each phase: inside the bar's end if it fits there, else just after it.
        const len0 = inner * total[j];
        const len1 = BW * total[j];
        const in0 = len0 >= est(text, 52) + 48;
        const in1 = len1 >= est(text, 24) + 36;
        const len = lerp(len0, len1) * grow;
        const x = lerp(pad, colX(j));
        const th = lerp(104, 40);
        const cy = lerp(top0(j) + 44 + 52, yStrip + 20);
        const ink = (inside: boolean) => (inside ? interpolateColors(win, [0, 1], [a.brand, c.white]) : interpolateColors(win, [0, 1], [c.ink, a.brand]));
        return (
          <div key={j}>
            <div style={abs({ left: x, top: lerp(top0(j), pad), ...label, fontSize: 26, lineHeight: 1.2, whiteSpace: "nowrap", ...rise(t, Math.min(at(0), 0.4 + j * 0.08), 24) })}>{names[j]}</div>
            <div style={{ opacity: 1 - gone }}>
              {/* The empty track, there from the slide's open so the card isn't blank before the first reveal. */}
              <div style={abs({ left: x, ...mid(cy), width: lerp(inner, BW), height: th, borderRadius: Math.min(24, th / 2), background: a.soft, opacity: prog(t, Math.min(at(0), 0.45 + j * 0.08), 0.5) })} />
              <div
                style={abs({
                  left: x,
                  ...mid(cy),
                  width: len,
                  height: th,
                  borderRadius: Math.min(24, th / 2),
                  background: interpolateColors(win, [0, 1], [a.lilac, a.brand]),
                  scale: 1 + 0.04 * Math.sin(Math.PI * win),
                  transformOrigin: "left center",
                })}
              />
              <div
                style={abs({
                  left: x + len + lerp(in0 ? -24 : 16, in1 ? -16 : 14),
                  top: cy,
                  translate: `${lerp(in0 ? -100 : 0, in1 ? -100 : 0)}% -50%`,
                  ...label,
                  fontSize: lerp(52, 24),
                  lineHeight: 1,
                  letterSpacing: "-0.03em",
                  color: interpolateColors(fold, [0, 1], [ink(in0), ink(in1)]),
                  opacity: prog(t, at(0) + 0.5, 0.4),
                  whiteSpace: "nowrap",
                })}
              >
                {text}
              </div>
            </div>
          </div>
        );
      })}

      {/* Reveal 2: each contender's cases as a strip of group shares, the heaviest purple. A segment too narrow for its
          label gets it under the strip instead, joined by a short leader, nudged sideways so neighbours don't collide. */}
      {[0, 1].map((j) => {
        const heavy = share[j].indexOf(Math.max(...share[j]));
        let x = colX(j);
        const segs = groups.map((g, i) => {
          const w = share[j][i] * CW;
          const left = x;
          x += w;
          const text = [g.label, g.label.split(" ")[0]].find((s) => w - 4 >= est(s, 20) + 24);
          return { i, left, w, text, lw: est(g.label, 20), lx: left + w / 2 - est(g.label, 20) / 2 };
        });
        const out = segs.filter((s) => !s.text);
        let edge = colX(j);
        for (const o of out) edge = (o.lx = Math.max(o.lx, edge)) + o.lw + 10;
        edge = colX(j) + CW;
        for (const o of [...out].reverse()) edge = (o.lx = Math.min(o.lx, edge - o.lw)) - 10;
        return (
          <div key={j}>
            {segs.map(({ i, left, w, text }) => {
              const grow = Math.min(1, spr(t, at(2) + 0.5 + i * 0.1, 26));
              const bg = i === heavy ? a.brand : [a.lilac, a.soft][i % 2];
              return (
                <div
                  key={i}
                  style={abs({
                    left: left + 2,
                    top: yStrip,
                    width: Math.max(0, w - 4) * grow,
                    height: 40,
                    borderRadius: 14,
                    background: bg,
                    opacity: t < at(2) + 0.5 ? 0 : 1,
                    display: "flex",
                    alignItems: "center",
                    paddingLeft: 12,
                    boxSizing: "border-box",
                    overflow: "hidden",
                    ...label,
                    fontSize: 20,
                    whiteSpace: "nowrap",
                    color: i === heavy ? c.white : c.ink,
                  })}
                >
                  <span style={{ opacity: prog(t, at(2) + 0.8 + i * 0.1, 0.4) }}>{text}</span>
                </div>
              );
            })}
            {out.map(({ i, left, w, lw, lx }) => {
              const show = prog(t, at(2) + 0.8 + i * 0.1, 0.4);
              return (
                <div key={i} style={{ opacity: show }}>
                  <svg style={abs({ left: 0, top: 0, overflow: "visible" })} width={1} height={1}>
                    <line x1={left + w / 2} y1={yStrip + 44} x2={lx + lw / 2} y2={yLead} stroke={c.ghost} strokeWidth={2} strokeLinecap="round" />
                  </svg>
                  <div style={abs({ left: lx, top: yLead + 3, ...label, fontSize: 20, lineHeight: 1, whiteSpace: "nowrap" })}>{groups[i].label}</div>
                </div>
              );
            })}
          </div>
        );
      })}

      {groups.map((g, i) => {
        const start = rowAt(i);
        const win = ahead(rates[i]);
        const weigh = Math.min(1, spr(t, at(2) + i * 0.06, 30));
        const chip = spr(t, at(2) + 0.15 + i * 0.06);
        return (
          <div key={i} style={abs({ left: 0, top: rowY(i), width: W, height: R, ...rise(t, start, 32) })}>
            <div style={abs({ left: pad, ...mid(R / 2), width: labelW, ...label, fontSize: 24, lineHeight: 1.1 })}>{g.label}</div>
            {[0, 1].map((j) => {
              const len = BW * rates[i][j] * Math.min(1, spr(t, start + 0.1, 26));
              const lit = win === j ? Math.min(1, spr(t, start + 0.55, 30)) : 0;
              const thick = base + (Math.max(6, (share[j][i] * R) / maxShare) - base) * weigh;
              const lift = 15 * Math.min(1, chip);
              return (
                <div key={j}>
                  <div
                    style={abs({
                      left: colX(j),
                      ...mid(R / 2),
                      width: len,
                      height: thick,
                      borderRadius: Math.min(16, thick / 2),
                      background: interpolateColors(lit, [0, 1], [a.lilac, a.brand]),
                      scale: 1 + 0.06 * Math.sin(Math.PI * lit),
                      transformOrigin: "left center",
                    })}
                  />
                  <div style={abs({ left: colX(j) + len + 14, ...mid(R / 2 - lift), ...label, fontSize: 24, lineHeight: 1.1, whiteSpace: "nowrap", color: interpolateColors(lit, [0, 1], [c.ink, a.brand]) })}>
                    {fmt(rates[i][j])}
                  </div>
                  {t >= at(2) && (
                    <div style={abs({ left: colX(j) + len + 14, ...mid(R / 2 + lift), scale: chip, transformOrigin: "left center", padding: "2px 12px", borderRadius: 14, background: a.soft, ...label, fontSize: 20, lineHeight: 1.2, color: a.brand, whiteSpace: "nowrap" })}>
                      {g.counts[j][1].toLocaleString("en-US")}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}

      <div style={abs({ left: pad, ...(oneLine && note ? mid(yFoot + 24) : { top: yFoot }), maxWidth: inner, ...label, fontSize: 22, lineHeight: 1.3, color: c.body, ...rise(t, rowAt(n), 16) })}>
        {visual.by && <span>{visual.by}</span>}
        <span style={{ opacity: prog(t, at(2) + 0.3, 0.4) }}>{visual.by ? ` · ${weight}` : weight[0].toUpperCase() + weight.slice(1)}</span>
      </div>
      {note && (
        <div style={abs({ ...(oneLine ? { right: pad, top: yFoot } : { left: pad, top: yFoot + 42 }), scale: spr(t, pillAt), transformOrigin: oneLine ? "right center" : "left center" })}>
          <Pill bg={a.brand} size={24} style={{ color: c.white }}>
            {note}
          </Pill>
        </div>
      )}
    </div>
  );
};
