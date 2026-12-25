import type React from "react";
import { useMemo } from "react";
import { interpolateColors } from "remotion";
import { a, c, IconTile, label, MONO, newest, prog, range, rise, shell, spr } from "./brand";
import type { Scene } from "./Episode";
import { CodeBlock, Glyph } from "./visuals";

// For courses that walk through a codebase. A course with a `tree` (every file in the repo, in course.json) keeps
// the file tree on screen the whole time, and two slide types talk to it: `module` shows one file, `shelf` a few
// small ones. The tree opens the folders of whatever file is being talked about.

// A neighbour of a file: another file in the tree, or something outside it (`name` and `icon`), like the database.
type Neighbour = { file?: string; name?: string; icon?: string; note?: string };
export type ModuleVisual = { type: "module"; file: string; does: string; code?: string; line?: number; highlight?: number[][]; from?: Neighbour[]; to?: Neighbour[] };
export type ShelfVisual = { type: "shelf"; items: { file: string; also?: string[]; name?: string; does: string }[] };
type Props<V> = { visual: V; t: number; at: (k: number) => number; width: number };

const base = (path: string) => path.slice(path.lastIndexOf("/") + 1);
// page.tsx says nothing on its own, so a file with a common name keeps its folder.
const shortName = (path: string) => (/^(page|layout|route|index|actions|default|not-found|error)\.\w+$/.test(base(path)) ? path.split("/").slice(-2).join("/") : base(path));

const isFolder = (path: string) => !base(path).includes(".") && base(path) !== "Dockerfile";

// What the tree shows from second `at`: the files being talked about, and the ones they talk to.
type Stop = { at: number; main: string[]; near: string[] };
export const treeStops = (scenes: Scene[]): Stop[] => {
  const stops: Stop[] = [{ at: -1, main: [], near: [] }];
  for (const { slide, start, lines } of scenes) {
    const v = slide.visual;
    const reveals = lines.filter((l) => l.reveal).map((l) => l.start);
    if (v?.type === "module") {
      stops.push({ at: start, main: [v.file], near: [] });
      const near = [...(v.from ?? []), ...(v.to ?? [])].flatMap((n) => n.file ?? []);
      if (near.length && reveals.length) stops.push({ at: reveals[reveals.length - 1], main: [v.file], near });
    }
    if (v?.type === "shelf") v.items.forEach((item, k) => stops.push({ at: reveals[k] ?? start, main: [item.file, ...(item.also ?? [])], near: [] }));
    // A slide that isn't about a file closes the tree, so the last one doesn't stay lit
    if (v?.type !== "module" && v?.type !== "shelf") stops.push({ at: start, main: [], near: [] });
    for (const line of lines) if (line.open) stops.push({ at: line.start, main: [line.open].flat(), near: [] });
  }
  return stops.sort((x, y) => x.at - y.at);
};

type Node = { path: string; name: string; dir: boolean; children: Node[] };
type Row = { key: string; path: string; name: string; depth: number; kind: "dir" | "file" | "gap"; open?: boolean };

const build = (files: string[]): Node => {
  const root: Node = { path: "", name: "", dir: true, children: [] };
  for (const file of files) {
    let node = root;
    for (const [i, name] of file.split("/").entries()) {
      const path = file.split("/").slice(0, i + 1).join("/");
      let next = node.children.find((child) => child.path === path);
      if (!next) node.children.push((next = { path, name, dir: path !== file, children: [] }));
      node = next;
    }
  }
  const sort = (node: Node) => {
    node.children.sort((x, y) => Number(y.dir) - Number(x.dir) || x.name.localeCompare(y.name));
    node.children.forEach(sort);
  };
  sort(root);
  return root;
};

const parents = (path: string) => path.split("/").map((_, i, parts) => parts.slice(0, i).join("/")).slice(1);

// The rows of one stop. Only the folders leading to its files are open. When that's still more than fits, the rows
// furthest from the file being talked about fold into a "12 more" row, so nothing important is ever out of view.
const rowsFor = (root: Node, stop: Stop, max: number): Row[] => {
  const wanted = [...stop.main, ...stop.near];
  const open = new Set(wanted.flatMap(parents));
  const all: Row[] = [];
  const walk = (node: Node, depth: number) => {
    for (const child of node.children) {
      const isOpen = child.dir && (open.has(child.path) || stop.main.includes(child.path));
      all.push({ key: child.path, path: child.path, name: child.name, depth, kind: child.dir ? "dir" : "file", open: isOpen });
      if (isOpen) walk(child, depth + 1);
    }
  };
  walk(root, 0);
  const focus = all.flatMap((row, i) => (stop.main.includes(row.path) ? [i] : []));
  const must = new Set(all.flatMap((row, i) => (wanted.includes(row.path) || open.has(row.path) ? [i] : [])));
  const distance = (i: number) => (focus.length ? Math.min(...focus.map((f) => Math.abs(f - i))) : i);
  const order = range(all.length).sort((x, y) => Number(must.has(y)) - Number(must.has(x)) || distance(x) - distance(y));
  const shown = new Set<number>();
  const fold = () => {
    const rows: Row[] = [];
    for (let i = 0; i < all.length; i++) {
      if (shown.has(i)) {
        rows.push(all[i]);
        continue;
      }
      const from = i;
      while (i + 1 < all.length && !shown.has(i + 1)) i++;
      // One hidden row would take as much room as the row that says so
      if (i === from) rows.push(all[i]);
      else rows.push({ key: `gap:${all[from - 1]?.path ?? ""}`, path: all[from].path, name: `${i - from + 1} more`, depth: Math.min(all[from].depth, all[i].depth), kind: "gap" });
    }
    return rows;
  };
  for (const i of order) {
    shown.add(i);
    if (fold().length > max && !must.has(i)) shown.delete(i);
  }
  // Files spread over many folders leave too many "more" rows. The deepest go first, the files themselves never do.
  const rows = fold();
  const needed = new Set([...must].map((i) => all[i].key));
  while (rows.length > max) {
    const spare = rows.filter((row) => !needed.has(row.key)).sort((x, y) => y.depth - x.depth)[0];
    if (!spare) break;
    rows.splice(rows.indexOf(spare), 1);
  }
  return rows;
};

const ROW = 34;
const HEAD = 84;

// The file tree on the left. Rows glide to their new place when another folder opens. The file being talked about
// is purple, the files it talks to are lilac, and files that have been covered stay black while the rest are grey.
export const Explorer: React.FC<{ t: number; title: string; files: string[]; stops: Stop[]; height: number }> = ({ t, title, files, stops, height }) => {
  const layouts = useMemo(() => {
    const root = build(files);
    const max = Math.floor((height - HEAD - 24) / ROW);
    return stops.map((stop) => {
      const rows = rowsFor(root, stop, max);
      return { rows, y: new Map(rows.map((row, i) => [row.key, i * ROW])) };
    });
  }, [files, stops, height]);
  const i = stops.findLastIndex((stop) => stop.at <= t);
  const [now, before] = [layouts[i], layouts[Math.max(0, i - 1)]];
  const k = i === 0 ? 1 : prog(t, stops[i].at, 0.8);
  const seen = new Set(stops.slice(0, i + 1).flatMap((stop) => stop.main));
  // Where a row that isn't in `y` comes from or goes to: its closest folder that is
  const home = (row: Row, y: Map<string, number>) => {
    const folder = parents(row.path).reverse().find((path) => y.has(path));
    return folder === undefined ? undefined : y.get(folder);
  };
  const rows = new Map([...before.rows, ...now.rows].map((row) => [row.key, row]));
  const level = (stop: Stop, path: string) => (stop.main.includes(path) ? 2 : stop.near.includes(path) ? 1 : 0);
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: 48, background: c.muted }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, height: HEAD, padding: "8px 32px 0", boxSizing: "border-box", ...label, fontSize: 24 }}>
        <Glyph name="folder-git-2" size={28} color={a.brand} />
        {title}
      </div>
      <div style={{ position: "absolute", left: 16, right: 16, top: HEAD }}>
        {[...rows.values()].map((row) => {
          const [y0, y1] = [before.y.get(row.key), now.y.get(row.key)];
          const from = y0 ?? home(row, before.y) ?? y1 ?? 0;
          const to = y1 ?? home(row, now.y) ?? from;
          const opacity = y1 === undefined ? Math.max(0, 1 - k * 2) : y0 === undefined ? k : 1;
          if (opacity <= 0) return null;
          const [l0, l1] = [level(stops[Math.max(0, i - 1)], row.path), level(stops[i], row.path)];
          const lit = row.kind === "gap" ? 0 : l0 + (l1 - l0) * k;
          const ink = row.kind === "file" && !seen.has(row.path) ? c.body : row.kind === "gap" ? c.ghost : c.ink;
          const color = interpolateColors(lit, [0, 1, 2], [ink, a.brand, c.white]);
          return (
            <div
              key={row.key}
              style={{
                position: "absolute",
                top: from + (to - from) * k,
                left: 0,
                right: 0,
                height: ROW,
                boxSizing: "border-box",
                display: "flex",
                alignItems: "center",
                gap: 9,
                paddingLeft: 12 + row.depth * 20,
                paddingRight: 10,
                borderRadius: 12,
                background: interpolateColors(lit, [0, 1, 2], ["rgba(208, 206, 255, 0)", a.lilac, a.brand]),
                opacity,
                zIndex: lit > 0 ? 1 : 0,
                color,
              }}
            >
              <Glyph name={row.kind === "gap" ? "ellipsis" : row.kind === "file" ? "file" : row.open ? "folder-open" : "folder"} size={20} color={color} />
              <span style={{ minWidth: 0, fontFamily: row.kind === "gap" ? label.fontFamily : MONO, fontVariantLigatures: "none", fontSize: row.kind === "gap" ? 17 : 18.5, letterSpacing: "-0.02em", color: row.kind === "gap" ? c.body : color, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {row.name}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const CARD = 62;
const GAP = 12;
const HUB = 88;
const WIRE = 64;

// One file: what it does in a sentence, its most important lines, and then who uses it (left) and what it uses
// (right). Reveal 0 shows the sentence and the code, one reveal per highlight group, and the last one the neighbours.
export const Module: React.FC<Props<ModuleVisual>> = ({ visual, t, at, width }) => {
  const { file, does, code, line, highlight = [], from = [], to = [] } = visual;
  const last = at(highlight.length + 1);
  const rows = Math.max(from.length, to.length, 1);
  const H = rows * CARD + (rows - 1) * GAP;
  const side = (width - HUB - 2 * WIRE) / 2;
  const top = (list: Neighbour[], i: number) => (H - (list.length * CARD + (list.length - 1) * GAP)) / 2 + i * (CARD + GAP);
  const column = (list: Neighbour[], x: number, delay: number) =>
    list.map((n, i) => (
      <div key={`${x}${i}`} style={{ position: "absolute", left: x, top: top(list, i), width: side, height: CARD, boxSizing: "border-box", display: "flex", alignItems: "center", gap: 14, padding: "0 16px", borderRadius: 20, background: c.white, ...rise(t, last + delay + i * 0.1, 24) }}>
        <Glyph name={n.icon ?? "file-code"} size={28} color={a.brand} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: MONO, fontVariantLigatures: "none", fontSize: 20, lineHeight: 1.25, letterSpacing: "-0.02em", color: c.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.name ?? shortName(n.file!)}</div>
          {n.note && <div style={{ ...label, fontSize: 18, lineHeight: 1.25, color: c.body, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{n.note}</div>}
        </div>
      </div>
    ));
  const wire = (key: string, x1: number, y1: number, x2: number, y2: number, start: number) => {
    const grow = Math.min(1, spr(t, start, 30));
    return (
      <g key={key} opacity={grow > 0 ? 1 : 0}>
        <path d={`M${x1} ${y1} C${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2 - 4} ${y2}`} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - grow} />
        <path d={`M${x2 - 13} ${y2 - 9} L${x2 - 3} ${y2} L${x2 - 13} ${y2 + 9}`} opacity={grow > 0.85 ? 1 : 0} />
      </g>
    );
  };
  return (
    <div style={{ width, height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 28 }}>
      <div style={{ ...label, fontSize: 31, lineHeight: 1.3, color: c.body, textWrap: "pretty", ...rise(t, at(0), 24) }}>{does}</div>
      {code && (
        <div style={rise(t, at(0) + 0.15)}>
          <CodeBlock code={code} highlight={highlight} file={file} line={line} t={t} at={(k) => at(k + 1)} width={width} room={190} />
        </div>
      )}
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, ...label, fontSize: 20, color: c.body, ...rise(t, last, 12) }}>
          <span>{from.length > 0 && "Used by"}</span>
          <span style={{ width: side }}>{to.length > 0 && "Talks to"}</span>
        </div>
        <div style={{ position: "relative", height: H }}>
          <svg width={width} height={H} fill="none" stroke={a.brand} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
            {from.map((_, i) => wire(`f${i}`, side + 6, top(from, i) + CARD / 2, side + WIRE - 4, H / 2, last + 0.25 + i * 0.1))}
            {to.map((_, i) => wire(`t${i}`, side + WIRE + HUB + 6, H / 2, side + 2 * WIRE + HUB - 4, top(to, i) + CARD / 2, last + 0.5 + i * 0.1))}
          </svg>
          {column(from, 0, 0.1)}
          <div style={{ position: "absolute", left: side + WIRE, top: H / 2 - HUB / 2, ...rise(t, last, 24) }}>
            <IconTile size={HUB} bg={a.brand}>
              <Glyph name="file-code" size={44} color={c.white} />
            </IconTile>
          </div>
          {column(to, width - side, 0.4)}
        </div>
      </div>
    </div>
  );
};

// A few small files that belong together, each with one line about its job. Item k lights up at its reveal.
export const Shelf: React.FC<Props<ShelfVisual>> = ({ visual: { items }, t, at, width }) => {
  const cols = items.length > 4 ? 2 : 1;
  const n = items.length;
  return (
    <div style={{ width, display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 20 }}>
      {items.map((item, k) => {
        const lit = newest(t, at, k, n);
        return (
          <div key={item.file} style={{ minHeight: cols === 2 ? 148 : 136, boxSizing: "border-box", display: "flex", alignItems: "center", gap: 20, padding: "18px 24px", borderRadius: 32, background: interpolateColors(lit, [0, 1], [c.white, a.brand]), scale: 1 + 0.03 * Math.sin(Math.PI * lit), ...shell(t, k, at(k), 32) }}>
            <IconTile size={cols === 2 ? 60 : 76} bg={interpolateColors(lit, [0, 1], [a.lilac, c.white])}>
              <Glyph name={isFolder(item.file) ? "folder" : item.also ? "files" : "file-code"} size={cols === 2 ? 30 : 38} color={a.brand} />
            </IconTile>
            <div style={{ minWidth: 0, ...rise(t, at(k), 16) }}>
              <div style={{ fontFamily: MONO, fontVariantLigatures: "none", fontSize: cols === 2 ? 21 : 26, lineHeight: 1.3, letterSpacing: "-0.02em", color: interpolateColors(lit, [0, 1], [c.ink, c.white]), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.name ?? shortName(item.file)}</div>
              <div style={{ ...label, marginTop: 4, fontSize: cols === 2 ? 20 : 25, lineHeight: 1.3, color: interpolateColors(lit, [0, 1], [c.body, a.lilac]) }}>{item.does}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
