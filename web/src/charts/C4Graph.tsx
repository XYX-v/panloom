import { useMemo, useState } from "react";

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

const W = 1440;
const H = 336;
const PAD = 44;
const BASE_Y = 250;
const LANE = 62;

function tickLabel(bp: number): string {
  return `${(bp / 1_000_000).toFixed(2)} Mb`;
}

interface Props {
  graph: RegionGraph;
}

export function C4Graph({ graph }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);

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

    return { pos, byId, edges, widthOf, ticks };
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
      // An edge lies on a route through the active node when its tail can
      // reach that node and its head is reachable from it.
      if (backward.has(edge.from) && forward.has(edge.to)) path.add(`${edge.from}->${edge.to}`);
    }
    return path;
  }, [active, graph]);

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
  }

  return (
    <div className="plate">
      <svg
        className="plate__svg"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${graph.region_id} 泛基因组图：${graph.node_count} 个节点，${graph.edge_count} 条边，其中 ${graph.backbone_count} 个在参考主干上`}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onMouseLeave={() => setHovered(null)}
      >
        {layout.ticks.map((tick) => (
          <g key={tick.label}>
            <line x1={tick.x} x2={tick.x} y1={BASE_Y + 18} y2={BASE_Y + 26} stroke="var(--hairline-strong)" />
            <text x={tick.x} y={BASE_Y + 44} className="plate__tick" textAnchor="middle">
              {tick.label}
            </text>
          </g>
        ))}

        <line x1={PAD} x2={W - PAD} y1={BASE_Y} y2={BASE_Y} stroke="var(--hairline-strong)" strokeWidth="1" />

        {layout.edges.map((edge) => {
          const isLit = lit.has(edge.key);
          return (
            <path
              key={edge.key}
              d={edge.d}
              fill="none"
              stroke={isLit ? "var(--highlight)" : edge.spine ? "var(--graph-core)" : "var(--graph-alt)"}
              strokeWidth={isLit ? 2.4 : edge.spine ? 1.9 : 1.25}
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
                  fill={isActive ? "var(--highlight)" : "var(--graph-core)"}
                  className="plate__node"
                />
              ) : (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isActive ? 5.4 : 3.2}
                  fill={isActive ? "var(--highlight)" : "var(--paper)"}
                  stroke={isActive ? "var(--highlight)" : "var(--graph-alt)"}
                  strokeWidth="1.4"
                  className="plate__node"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={14}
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
          {graph.region_id.toUpperCase()} · {graph.reference} ·{" "}
          {(graph.start / 1_000_000).toFixed(2)}–{(graph.end / 1_000_000).toFixed(2)} Mb
        </span>
        <span className="mono plate__readout" aria-live="polite">
          {activeNode
            ? `${activeNode.id} · ${activeNode.length} bp · ${activeNode.backbone ? "主干" : `支路 ${activeNode.y}`} · ${activeNode.so.toLocaleString()}`
            : `${graph.node_count} 节点 / ${graph.edge_count} 边 / ${graph.backbone_count} 在主干`}
        </span>
      </figcaption>
    </div>
  );
}
