import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { bakeSvg, downloadBlob, svgToPng } from "../data/export";

export interface GraphNode {
  id: string;
  length: number;
  so: number;
  sr: number;
  x: number;
  y: number;
  backbone: boolean;
  preview: string;
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface RegionGraph {
  region_id: string;
  reference: string;
  start: number;
  end: number;
  node_count: number;
  edge_count: number;
  backbone_count: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  backbone: string[];
}

export interface GraphHandle {
  exportSvg: () => void;
  exportPng: () => Promise<void>;
}

const W = 1440;
const H = 420;
const PAD = 44;
const BASE_Y = 300;
const LANE = 62;

function tickLabel(bp: number): string {
  return `${(bp / 1_000_000).toFixed(2)} Mb`;
}

interface Props {
  graph: RegionGraph;
  explore?: boolean;
  lang?: "zh" | "en";
}

export const C4Graph = forwardRef<GraphHandle, Props>(function C4Graph({ graph, explore = false, lang = "zh" }, ref) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, w: W, h: H });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const layout = useMemo(() => {
    const span = Math.max(1, graph.end - graph.start);
    const xOf = (so: number) => PAD + ((so - graph.start) / span) * (W - PAD * 2);
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    const pos = new Map<string, { x: number; y: number }>();
    const maxLen = Math.max(...graph.nodes.map((node) => node.length), 1);
    const widthOf = (length: number) => 5 + 72 * (Math.log1p(length) / Math.log1p(maxLen));

    for (const node of graph.nodes) {
      pos.set(node.id, {
        x: xOf(node.so),
        y: node.backbone ? BASE_Y : BASE_Y - LANE * Math.max(1, node.y),
      });
    }

    const degree = new Map<string, { in: string[]; out: string[] }>();
    for (const node of graph.nodes) degree.set(node.id, { in: [], out: [] });
    for (const edge of graph.edges) {
      degree.get(edge.from)?.out.push(edge.to);
      degree.get(edge.to)?.in.push(edge.from);
    }

    const edges = graph.edges
      .map((edge) => {
        const a = byId.get(edge.from);
        const b = byId.get(edge.to);
        const pa = pos.get(edge.from);
        const pb = pos.get(edge.to);
        if (!a || !b || !pa || !pb) return null;
        const spine = a.backbone && b.backbone;
        const dx = Math.max(16, Math.abs(pb.x - pa.x) * 0.4);
        return {
          key: `${edge.from}->${edge.to}`,
          from: edge.from,
          to: edge.to,
          spine,
          d: `M${pa.x.toFixed(1)},${pa.y.toFixed(1)} C${(pa.x + dx).toFixed(1)},${pa.y.toFixed(1)} ${(pb.x - dx).toFixed(1)},${pb.y.toFixed(1)} ${pb.x.toFixed(1)},${pb.y.toFixed(1)}`,
        };
      })
      .filter((edge): edge is NonNullable<typeof edge> => edge !== null);

    const ticks: { x: number; label: string }[] = [];
    const step = 10_000;
    for (let bp = Math.ceil(graph.start / step) * step; bp <= graph.end; bp += step) {
      ticks.push({ x: xOf(bp), label: tickLabel(bp) });
    }

    return { pos, byId, edges, widthOf, ticks, degree };
  }, [graph]);

  const active = hovered ?? selected;
  const activeNode = active ? (layout.byId.get(active) ?? null) : null;

  const lit = useMemo(() => {
    if (!active) return new Set<string>();
    const forward = new Set<string>([active]);
    const backward = new Set<string>([active]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of graph.edges) {
        if (forward.has(edge.from) && !forward.has(edge.to)) {
          forward.add(edge.to);
          changed = true;
        }
        if (backward.has(edge.to) && !backward.has(edge.from)) {
          backward.add(edge.from);
          changed = true;
        }
      }
    }
    const path = new Set<string>();
    for (const edge of graph.edges) {
      if (backward.has(edge.from) && forward.has(edge.to)) path.add(`${edge.from}->${edge.to}`);
    }
    return path;
  }, [active, graph]);

  function zoomAt(clientX: number, clientY: number, factor: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * view.w + view.x;
    const py = ((clientY - rect.top) / rect.height) * view.h + view.y;
    const w = Math.min(W, Math.max(120, view.w * factor));
    const h = (w / W) * H;
    setView({
      x: Math.min(W - w, Math.max(0, px - ((px - view.x) / view.w) * w)),
      y: Math.min(H - h, Math.max(0, py - ((py - view.y) / view.h) * h)),
      w,
      h,
    });
  }

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !explore) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomAt(event.clientX, event.clientY, event.deltaY > 0 ? 1.12 : 0.88);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  });

  useImperativeHandle(ref, () => ({
    exportSvg() {
      const svg = svgRef.current;
      if (!svg) return;
      downloadBlob(`panloom-${graph.region_id}.svg`, new Blob([bakeSvg(svg)], { type: "image/svg+xml" }));
    },
    async exportPng() {
      const svg = svgRef.current;
      if (!svg) return;
      downloadBlob(`panloom-${graph.region_id}.png`, await svgToPng(svg));
    },
  }));

  function onKeyDown(event: React.KeyboardEvent<SVGSVGElement>) {
    const ordered = graph.backbone;
    if (!ordered.length) return;
    const index = active ? ordered.indexOf(active) : -1;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const next = Math.min(ordered.length - 1, Math.max(0, index + (event.key === "ArrowRight" ? 1 : -1)));
      setSelected(ordered[next] ?? null);
    }
    if (event.key === "Escape") setSelected(null);
    if (explore && (event.key === "+" || event.key === "=")) zoomAt(0, 0, 0.85);
    if (explore && event.key === "-") zoomAt(0, 0, 1.15);
  }

  const neighbours = active ? layout.degree.get(active) : null;

  return (
    <div className="plate">
      {explore ? (
        <div className="plate__tools">
          <button type="button" className="btn btn--quiet" onClick={() => setView({ x: 0, y: 0, w: W, h: H })}>
            {lang === "zh" ? "复位" : "Reset"}
          </button>
          <span className="mono muted">{Math.round((W / view.w) * 100)}%</span>
        </div>
      ) : null}
      <svg
        ref={svgRef}
        className="plate__svg"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${graph.region_id}: ${graph.node_count} nodes, ${graph.edge_count} edges`}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onMouseLeave={() => {
          setHovered(null);
          drag.current = null;
        }}
        onPointerDown={(event) => {
          if (!explore) return;
          drag.current = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y };
        }}
        onPointerMove={(event) => {
          if (!explore || !drag.current || !svgRef.current) return;
          const rect = svgRef.current.getBoundingClientRect();
          const dx = ((event.clientX - drag.current.x) / rect.width) * view.w;
          const dy = ((event.clientY - drag.current.y) / rect.height) * view.h;
          setView((prev) => ({
            ...prev,
            x: Math.min(W - prev.w, Math.max(0, drag.current!.vx - dx)),
            y: Math.min(H - prev.h, Math.max(0, drag.current!.vy - dy)),
          }));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      >
        {layout.ticks.map((tick) => (
          <g key={tick.label}>
            <line x1={tick.x} x2={tick.x} y1={BASE_Y + 18} y2={BASE_Y + 26} stroke="var(--rule-strong)" />
            <text x={tick.x} y={BASE_Y + 44} className="plate__tick" textAnchor="middle">
              {tick.label}
            </text>
          </g>
        ))}

        <line x1={PAD} x2={W - PAD} y1={BASE_Y} y2={BASE_Y} stroke="var(--rule-strong)" strokeWidth="1" />

        {layout.edges.map((edge) => {
          const isLit = lit.has(edge.key);
          return (
            <path
              key={edge.key}
              d={edge.d}
              fill="none"
              stroke={isLit ? "var(--gold)" : edge.spine ? "var(--navy)" : "var(--navy-mid)"}
              strokeWidth={isLit ? 2.4 : edge.spine ? 1.9 : 1.2}
              strokeOpacity={active && !isLit ? 0.18 : 1}
              className="plate__edge"
            />
          );
        })}

        {graph.nodes.map((node) => {
          const p = layout.pos.get(node.id);
          if (!p) return null;
          const isActive = active === node.id;
          const w = layout.widthOf(node.length);
          return (
            <g key={node.id}>
              {node.backbone ? (
                <rect
                  x={p.x - w / 2}
                  y={BASE_Y - 3}
                  width={w}
                  height={6}
                  fill={isActive ? "var(--gold)" : "var(--navy)"}
                  className="plate__node"
                />
              ) : (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isActive ? 5.4 : 3.2}
                  fill={isActive ? "var(--gold)" : "var(--bg)"}
                  stroke={isActive ? "var(--gold)" : "var(--navy-mid)"}
                  strokeWidth="1.4"
                  className="plate__node"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={16}
                fill="transparent"
                onMouseEnter={() => setHovered(node.id)}
                onClick={() => setSelected(selected === node.id ? null : node.id)}
                className="plate__hit"
              />
            </g>
          );
        })}
      </svg>

      <figcaption className="plate__caption">
        <span className="mono">
          {graph.region_id.toUpperCase()} · {graph.reference} · {(graph.start / 1_000_000).toFixed(2)}–
          {(graph.end / 1_000_000).toFixed(2)} Mb
        </span>
        <span className="mono plate__readout" aria-live="polite">
          {activeNode
            ? `${activeNode.id} · ${activeNode.length} bp · ${
                activeNode.backbone ? (lang === "zh" ? "主干" : "backbone") : `${lang === "zh" ? "支路" : "alt"} ${activeNode.y}`
              } · in ${neighbours?.in.length ?? 0} / out ${neighbours?.out.length ?? 0}`
            : `${graph.node_count} ${lang === "zh" ? "节点" : "nodes"} / ${graph.edge_count} ${
                lang === "zh" ? "边" : "edges"
              } / ${graph.backbone_count} ${lang === "zh" ? "在主干" : "on backbone"}`}
        </span>
      </figcaption>
    </div>
  );
});
