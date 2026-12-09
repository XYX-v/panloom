import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { downloadBlob } from "../data/export";
import { BubbleTrack } from "./BubbleTrack";
import { DiversityTrack, type ColumnStat } from "./DiversityTrack";
import { GeneTrack, type GeneBlock } from "./GeneTrack";
import { easeZoom, fitView, lerpView, motionOff, ZOOM_MS, type View } from "./viewMotion";

export interface GraphPath {
  id: string;
  color: string;
  nodes: readonly string[];
  faint?: boolean;
}

export interface ViewNode {
  id: string;
  length: number;
  so: number | null;
  sr: number | null;
  x: number;
  y: number;
  backbone: boolean;
  occupancy?: number;
  mask?: number;
  preview?: string;
}

export interface ViewGraph {
  region_id: string;
  reference: string;
  start: number;
  end: number;
  node_count: number;
  edge_count: number;
  backbone_count: number;
  path_count?: number;
  nodes: ViewNode[];
  edges: { from: string; to: string }[];
  backbone: string[];
  node_classes?: { core: number; shell: number; cloud: number; unassigned?: number };
  paths?: { name: string; accession?: string; nodes?: string[] }[];
}

export interface GraphHandle {
  exportPng: () => Promise<void>;
  exportSvg: () => void;
}

function token(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function originOf(node: ViewNode): number {
  return node.backbone && node.so != null ? node.so : node.x;
}

function maxOf(values: readonly number[], fallback = 1): number {
  let max = fallback;
  for (const value of values) {
    if (value > max) max = value;
  }
  return max;
}

function rectOf(node: ViewNode, view: View) {
  const origin = originOf(node);
  return {
    x: origin * view.scaleX + view.panX,
    y: node.y * view.scaleY + view.panY,
    w: Math.max(node.length * view.scaleX, 2),
    h: 18,
  };
}

function occupancyFill(occupancy: number, maxOcc: number, low: string, mid: string, high: string, mute: string): string {
  if (occupancy <= 0) return mute;
  if (maxOcc <= 20) {
    if (occupancy === 1) return low;
    if (occupancy >= 5) return high;
    return mid;
  }
  const t = occupancy / maxOcc;
  if (t <= 0.15) return low;
  if (t >= 0.7) return high;
  return mid;
}

const MAX_SOLID_PATHS = 2;
const MAX_FAINT_PATHS = 8;

function hatch(ctx: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, color: string) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const extra = box.h;
  for (let x = box.x - extra; x < box.x + box.w + extra; x += 4) {
    ctx.moveTo(x, box.y);
    ctx.lineTo(x - extra, box.y + extra);
  }
  ctx.stroke();
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function hitNode(graph: ViewGraph, view: View, x: number, y: number, slop = 8): ViewNode | null {
  let found: ViewNode | null = null;
  let best = Infinity;
  for (const node of graph.nodes) {
    const box = rectOf(node, view);
    if (x >= box.x - slop && x <= box.x + box.w + slop && y >= box.y - slop && y <= box.y + box.h + slop) {
      const area = box.w * box.h;
      if (area < best) {
        best = area;
        found = node;
      }
    }
  }
  return found;
}

export const GraphCanvas = forwardRef<
  GraphHandle,
  {
    graph: ViewGraph;
    selected: string | null;
    onSelect: (id: string | null) => void;
    tints?: Record<string, string> | null;
    risk?: Record<string, number> | null;
    highlight?: ReadonlySet<string> | null;
    viewWindow?: { start: number; end: number } | null;
    colorMode?: string;
    paths?: GraphPath[] | null;
    hoverPaths?: GraphPath[] | null;
    ghostPaths?: GraphPath[] | null;
    bubbles?: string[];
    selectedBubble?: string | null;
    onSelectBubble?: (id: string | null) => void;
    onHoverBubble?: (id: string | null) => void;
    hoverBubble?: string | null;
    lang?: "zh" | "en";
    layout?: "blocks" | "tubes";
    geneOf?: Record<string, string>;
    bubbleOf?: Record<string, string>;
    genes?: readonly GeneBlock[];
    selectedGene?: string | null;
    onSelectGene?: (symbol: string) => void;
    columnStats?: readonly ColumnStat[];
    onPathActivate?: (id: string) => void;
    graphSource?: "sv" | "gbz" | "gaf";
    pathSource?: "walks" | "bubble-members" | "gaf";
    thinEdges?: boolean;
  }
>(function GraphCanvas(
  {
    graph,
    selected,
    onSelect,
    tints = null,
    risk = null,
    highlight = null,
    viewWindow = null,
    colorMode = "backbone",
    paths = null,
    hoverPaths = null,
    ghostPaths = null,
    bubbles = [],
    selectedBubble = null,
    onSelectBubble,
    onHoverBubble,
    hoverBubble = null,
    lang = "zh",
    layout = "blocks",
    geneOf = {},
    bubbleOf = {},
    genes = [],
    selectedGene = null,
    onSelectGene,
    columnStats = [],
    onPathActivate,
    graphSource = "sv",
    pathSource = "bubble-members",
    thinEdges = false,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View>({ panX: 24, panY: 20, scaleX: 1, scaleY: 16 });
  const graphRef = useRef(graph);
  const selectedRef = useRef(selected);
  const tintsRef = useRef(tints);
  const riskRef = useRef(risk);
  const highlightRef = useRef(highlight);
  const onSelectRef = useRef(onSelect);
  const colorRef = useRef(colorMode);
  const windowRef = useRef(viewWindow);
  const pathsRef = useRef(paths);
  const hoverPathsRef = useRef(hoverPaths);
  const ghostPathsRef = useRef(ghostPaths);
  const layoutRef = useRef(layout);
  const hoverBubbleRef = useRef(hoverBubble);
  const geneOfRef = useRef(geneOf);
  const bubbleOfRef = useRef(bubbleOf);
  const onPathActivateRef = useRef(onPathActivate);
  const thinEdgesRef = useRef(thinEdges);
  const regionRef = useRef(graph.region_id);
  const fittedRef = useRef(false);
  const animRef = useRef<number | null>(null);
  const occMaxRef = useRef(1);
  const [tip, setTip] = useState<{ node: ViewNode; x: number; y: number } | null>(null);
  graphRef.current = graph;
  selectedRef.current = selected;
  tintsRef.current = tints;
  riskRef.current = risk;
  highlightRef.current = highlight;
  onSelectRef.current = onSelect;
  colorRef.current = colorMode;
  windowRef.current = viewWindow;
  pathsRef.current = paths;
  hoverPathsRef.current = hoverPaths;
  ghostPathsRef.current = ghostPaths;
  layoutRef.current = layout;
  hoverBubbleRef.current = hoverBubble;
  geneOfRef.current = geneOf;
  bubbleOfRef.current = bubbleOf;
  onPathActivateRef.current = onPathActivate;
  thinEdgesRef.current = thinEdges;

  function palette() {
    return {
      navy: token("--navy", "#1d3f66"),
      link: token("--link", "#3e6d8a"),
      gold: token("--gold", "#e5a50a"),
      mute: token("--mute", "#5c6573"),
      rule: token("--rule", "#d0d0d0"),
      bg: token("--bg", "#ffffff"),
      ink: token("--ink", "#1d2433"),
      madder: token("--madder", "#b13507"),
      occLow: token("--occ-low", "#f4e4b2"),
      occMid: token("--occ-mid", "#c47b16"),
      occHigh: token("--occ-high", "#1d3f66"),
      edge: token("--edge", "rgba(29, 63, 102, 0.35)"),
    };
  }

  function fillOf(node: ViewNode, colors: ReturnType<typeof palette>): string {
    const tint = tintsRef.current?.[node.id];
    if (tint) return tint;
    const score = riskRef.current?.[node.id];
    if (score != null) {
      const t = Math.max(0, Math.min(1, score));
      return `rgba(177, 53, 7, ${0.12 + 0.72 * t})`;
    }
    if (colorRef.current === "occupancy" && node.occupancy != null) {
      return occupancyFill(node.occupancy, occMaxRef.current, colors.occLow, colors.occMid, colors.occHigh, colors.mute);
    }
    if (colorRef.current === "length") {
      const t = Math.min(1, Math.log1p(node.length) / Math.log1p(40000));
      return t < 0.35 ? colors.mute : t < 0.7 ? colors.link : colors.navy;
    }
    return node.backbone ? colors.navy : colors.link;
  }

  function allPaths(): GraphPath[] {
    const selectedList = (pathsRef.current ?? []).slice(0, MAX_SOLID_PATHS).map((path) => ({ ...path, faint: false }));
    const hover = (hoverPathsRef.current ?? []).map((path) => ({ ...path, faint: true as const }));
    const ghosts = selectedList.length ? [] : (ghostPathsRef.current ?? []);
    const faint = [...ghosts, ...hover].slice(0, MAX_FAINT_PATHS).map((path) => ({ ...path, faint: true }));
    return [...faint, ...selectedList];
  }

  function drawRibbon(
    ctx: CanvasRenderingContext2D,
    byId: Map<string, ViewNode>,
    view: View,
    path: GraphPath,
    offset: number,
  ) {
    const nodes = path.nodes.map((id) => byId.get(id)).filter((node): node is ViewNode => Boolean(node));
    if (nodes.length < 1) return;
    ctx.strokeStyle = path.color;
    ctx.lineWidth = path.faint ? 2.5 : 4;
    ctx.globalAlpha = path.faint ? 0.28 : 0.92;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    nodes.forEach((node, index) => {
      const box = rectOf(node, view);
      const x = box.x + box.w / 2;
      const y = box.y + box.h / 2 + offset;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
  }

  const draw = () => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const ratio = window.devicePixelRatio || 1;
    const width = parent.clientWidth || 1;
    const height = Math.max(parent.clientHeight, 1);
    canvas.width = Math.max(1, Math.floor(width * ratio));
    canvas.height = Math.max(1, Math.floor(height * ratio));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const colors = palette();
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, width, height);
    const view = viewRef.current;
    const current = graphRef.current;
    occMaxRef.current = maxOf(current.nodes.map((node) => node.occupancy ?? 0), 1);
    const byId = new Map(current.nodes.map((node) => [node.id, node]));
    const dense = current.nodes.length > 2500;
    const pathList = allPaths().map((path) => ({ ...path, set: new Set(path.nodes) }));
    const tubes = layoutRef.current === "tubes";
    const hoverMembers = hoverBubbleRef.current ? new Set(hoverBubbleRef.current.replace(/^b:/, "").split(".").filter(Boolean)) : null;
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.edge;
    ctx.globalAlpha = pathList.length ? 0.18 : 1;
    const edgeCount = current.edges.length;
    const stride = thinEdgesRef.current && edgeCount > 4000 ? Math.ceil(edgeCount / 4000) : 1;
    const near = highlightRef.current;
    const selectedId = selectedRef.current;
    ctx.beginPath();
    for (let i = 0; i < edgeCount; i += 1) {
      const edge = current.edges[i];
      if (!edge) continue;
      const adjacent =
        Boolean(selectedId && (edge.from === selectedId || edge.to === selectedId)) ||
        Boolean(near && (near.has(edge.from) || near.has(edge.to)));
      if (!adjacent && stride > 1 && i % stride !== 0) continue;
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) continue;
      const a = rectOf(from, view);
      const b = rectOf(to, view);
      if ((a.x > width && b.x > width) || (a.x + a.w < 0 && b.x + b.w < 0)) continue;
      ctx.moveTo(a.x + a.w / 2, a.y + a.h / 2);
      ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    canvas.dataset.edgeStride = String(stride);

    if (tubes) {
      pathList.forEach((path, index) => {
        const offset = (index - (pathList.length - 1) / 2) * 3.2;
        drawRibbon(ctx, byId, view, path, offset);
      });
    } else {
      for (const path of pathList.filter((item) => !item.faint)) {
        ctx.strokeStyle = path.color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        for (const edge of current.edges) {
          if (!path.set.has(edge.from) || !path.set.has(edge.to)) continue;
          const from = byId.get(edge.from);
          const to = byId.get(edge.to);
          if (!from || !to) continue;
          const a = rectOf(from, view);
          const b = rectOf(to, view);
          ctx.moveTo(a.x + a.w / 2, a.y + a.h / 2);
          ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
        }
        ctx.stroke();
      }
      for (const path of pathList.filter((item) => item.faint)) {
        ctx.strokeStyle = path.color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        for (const edge of current.edges) {
          if (!path.set.has(edge.from) || !path.set.has(edge.to)) continue;
          const from = byId.get(edge.from);
          const to = byId.get(edge.to);
          if (!from || !to) continue;
          const a = rectOf(from, view);
          const b = rectOf(to, view);
          ctx.moveTo(a.x + a.w / 2, a.y + a.h / 2);
          ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;

    const lit = highlightRef.current;
    let sample: { id: string; x: number; y: number; backbone: boolean; area: number } | null = null;
    for (const node of current.nodes) {
      const box = rectOf(node, view);
      if (box.x > width || box.x + box.w < 0 || box.y > height || box.y + box.h < 0) continue;
      if (dense && box.w < 0.45 && node.id !== selectedRef.current) {
        ctx.fillStyle = fillOf(node, colors);
        ctx.fillRect(box.x, box.y, Math.max(box.w, 1), 3);
        continue;
      }
      const members = pathList.filter((path) => path.set.has(node.id) && !path.faint);
      const faded = pathList.some((path) => !path.faint)
        ? members.length === 0
        : lit != null && !lit.has(node.id);
      ctx.globalAlpha = faded ? 0.16 : 1;
      if (tubes) {
        ctx.fillStyle = colors.bg;
        roundRect(ctx, box.x, box.y, box.w, box.h, 4);
        ctx.fill();
        ctx.strokeStyle = members[0]?.color ?? fillOf(node, colors);
        ctx.lineWidth = members.length ? 2 : 1;
        ctx.stroke();
        ctx.lineWidth = 1;
      } else if (members.length >= 2) {
        ctx.fillStyle = members[0]?.color ?? fillOf(node, colors);
        ctx.fillRect(box.x, box.y, box.w / 2, box.h);
        ctx.fillStyle = members[1]?.color ?? colors.gold;
        ctx.fillRect(box.x + box.w / 2, box.y, box.w / 2, box.h);
      } else {
        ctx.fillStyle = members[0]?.color ?? fillOf(node, colors);
        ctx.fillRect(box.x, box.y, box.w, box.h);
      }
      const score = riskRef.current?.[node.id];
      if (score != null && score >= 0.5) hatch(ctx, box, "rgba(255,255,255,0.45)");
      if (node.occupancy === 1 && colorRef.current === "occupancy") {
        ctx.strokeStyle = colors.gold;
        ctx.strokeRect(box.x, box.y, box.w, box.h);
      }
      if (hoverMembers?.has(node.id)) {
        ctx.strokeStyle = colors.gold;
        ctx.globalAlpha = 0.85;
        ctx.strokeRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2);
      }
      if (node.id === selectedRef.current) {
        ctx.strokeStyle = colors.gold;
        ctx.lineWidth = 2;
        ctx.strokeRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2);
        ctx.lineWidth = 1;
      } else if (!tubes && members.length === 1) {
        ctx.strokeStyle = members[0]?.color ?? colors.navy;
        ctx.strokeRect(box.x, box.y, box.w, box.h);
      }
      ctx.globalAlpha = 1;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      if (cx >= 0 && cx <= width && cy >= 0 && cy <= height) {
        const area = box.w * box.h;
        const betterFork = sample?.backbone && !node.backbone;
        const smaller = sample != null && node.backbone === sample.backbone && area < sample.area;
        if (!sample || betterFork || smaller) {
          sample = { id: node.id, x: cx, y: cy, backbone: node.backbone, area };
        }
      }
    }
    if (sample) {
      canvas.dataset.sampleId = sample.id;
      canvas.dataset.sampleX = String(Math.round(sample.x));
      canvas.dataset.sampleY = String(Math.round(sample.y));
    }
    canvas.dataset.paths = pathList.filter((path) => !path.faint).map((path) => path.id).join(",");
    canvas.dataset.pathcount = String(pathList.filter((path) => !path.faint).reduce((n, path) => n + path.nodes.length, 0));
    canvas.dataset.layout = layoutRef.current;
    canvas.dataset.graph = graphSource;
    canvas.dataset.graphSource = graphSource;
    canvas.dataset.nodeCount = String(current.node_count);
    canvas.dataset.pathSource = pathSource;

    if (colorRef.current === "occupancy") {
      const swatches: [string, string][] = [
        [colors.occLow, "low"],
        [colors.occMid, "mid"],
        [colors.occHigh, "high"],
      ];
      ctx.font = "12px 'IBM Plex Mono', monospace";
      ctx.fillStyle = colors.ink;
      ctx.fillText("occ", 8, 16);
      swatches.forEach((item, index) => {
        const x = 40 + index * 44;
        ctx.fillStyle = item[0];
        ctx.fillRect(x, 6, 14, 12);
        ctx.strokeStyle = colors.rule;
        ctx.strokeRect(x, 6, 14, 12);
        ctx.fillStyle = colors.mute;
        ctx.fillText(item[1], x + 16, 16);
      });
    }

    ctx.fillStyle = colors.mute;
    ctx.font = "12px 'IBM Plex Mono', monospace";
    const start = current.start;
    const end = current.end;
    const span = Math.max(end - start, 1);
    const step = span > 2_000_000 ? 500_000 : span > 200_000 ? 50_000 : 10_000;
    const first = Math.ceil(start / step) * step;
    for (let bp = first; bp <= end; bp += step) {
      const x = bp * view.scaleX + view.panX;
      if (x < 0 || x > width) continue;
      ctx.strokeStyle = colors.rule;
      ctx.beginPath();
      ctx.moveTo(x, height - 22);
      ctx.lineTo(x, height - 14);
      ctx.stroke();
      const label = current.region_id === "ecoli" ? `${Math.round(bp / 1000)} kb` : `${(bp / 1_000_000).toFixed(2)} Mb`;
      if (x > 40 && x < width - 48) ctx.fillText(label, x + 4, height - 8);
    }

    drawMini(width, colors);
    canvas.dataset.ready = "1";
    canvas.dataset.scale = view.scaleX.toExponential(4);
  };

  function drawMini(width: number, colors: ReturnType<typeof palette>, draft?: { a: number; b: number }) {
    const mini = miniRef.current;
    if (!mini) return;
    const ratio = window.devicePixelRatio || 1;
    const height = 36;
    mini.width = Math.max(1, Math.floor(width * ratio));
    mini.height = Math.max(1, Math.floor(height * ratio));
    mini.style.width = `${width}px`;
    mini.style.height = `${height}px`;
    const ctx = mini.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, width, height);
    const current = graphRef.current;
    const span = Math.max(current.end - current.start, 1);
    const xOf = (bp: number) => ((bp - current.start) / span) * (width - 8) + 4;
    ctx.fillStyle = colors.navy;
    for (const node of current.nodes) {
      if (!node.backbone) continue;
      const x = xOf(originOf(node));
      const w = Math.max((node.length / span) * (width - 8), 1);
      ctx.fillRect(x, 12, w, 6);
    }
    const view = viewRef.current;
    const parent = canvasRef.current?.parentElement;
    const visW = parent?.clientWidth ?? width;
    const left = (0 - view.panX) / view.scaleX;
    const right = (visW - view.panX) / view.scaleX;
    const x1 = draft ? xOf(draft.a) : xOf(left);
    const x2 = draft ? xOf(draft.b) : xOf(right);
    ctx.strokeStyle = colors.gold;
    ctx.strokeRect(Math.min(x1, x2), 4, Math.max(8, Math.abs(x2 - x1)), 28);
  }

  function cancelAnim() {
    if (animRef.current == null) return;
    cancelAnimationFrame(animRef.current);
    animRef.current = null;
  }

  function targetView(): View | null {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return null;
    const width = parent.clientWidth;
    const height = parent.clientHeight;
    if (width < 8 || height < 8) return null;
    const current = graphRef.current;
    const start = windowRef.current?.start ?? current.start;
    const end = windowRef.current?.end ?? current.end;
    const maxY = maxOf(current.nodes.map((node) => node.y), 1);
    return fitView(start, end, maxY, width, height);
  }

  function applyView(next: View, animate: boolean) {
    cancelAnim();
    if (!animate || motionOff() || !fittedRef.current) {
      viewRef.current = next;
      draw();
      return;
    }
    const from = { ...viewRef.current };
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / ZOOM_MS);
      viewRef.current = lerpView(from, next, easeZoom(t));
      draw();
      if (t < 1) animRef.current = requestAnimationFrame(tick);
      else animRef.current = null;
    };
    animRef.current = requestAnimationFrame(tick);
  }

  function bpFromMiniX(clientX: number): number {
    const mini = miniRef.current;
    const current = graphRef.current;
    if (!mini) return current.start;
    const bounds = mini.getBoundingClientRect();
    const x = clientX - bounds.left;
    const span = Math.max(current.end - current.start, 1);
    const t = Math.max(0, Math.min(1, (x - 4) / Math.max(bounds.width - 8, 1)));
    return current.start + t * span;
  }

  function jumpToBp(bp: number) {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!parent) return;
    const view = viewRef.current;
    view.panX = parent.clientWidth / 2 - bp * view.scaleX;
    draw();
  }

  function fitBpRange(a: number, b: number) {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!parent) return;
    const start = Math.min(a, b);
    const end = Math.max(a, b);
    if (end - start < 8) {
      jumpToBp((start + end) / 2);
      return;
    }
    const maxY = maxOf(graphRef.current.nodes.map((node) => node.y), 1);
    applyView(fitView(start, end, maxY, parent.clientWidth, parent.clientHeight), true);
  }

  useImperativeHandle(ref, () => ({
    async exportPng() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (blob) downloadBlob(`panloom-${graph.region_id}.png`, blob);
    },
    exportSvg() {
      const colors = palette();
      const W = 1440;
      const H = 420;
      const start = graph.start;
      const span = Math.max(graph.end - start, 1);
      const maxY = maxOf(graph.nodes.map((n) => n.y), 1);
      const sx = (W - 48) / span;
      const sy = Math.min(28, (H - 48) / (maxY + 2));
      const xOf = (bp: number) => 24 + (bp - start) * sx;
      const byId = new Map(graph.nodes.map((n) => [n.id, n]));
      const parts = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">`,
        `<rect width="${W}" height="${H}" fill="${colors.bg}"/>`,
      ];
      for (const edge of graph.edges) {
        const from = byId.get(edge.from);
        const to = byId.get(edge.to);
        if (!from || !to) continue;
        parts.push(
          `<line x1="${xOf(originOf(from))}" y1="${from.y * sy + 20}" x2="${xOf(originOf(to))}" y2="${to.y * sy + 20}" stroke="${colors.link}" stroke-opacity="0.35"/>`,
        );
      }
      for (const node of graph.nodes) {
        const fill = tints?.[node.id] ?? (node.backbone ? colors.navy : colors.link);
        const w = Math.max(node.length * sx, 2);
        parts.push(`<rect x="${xOf(originOf(node))}" y="${node.y * sy + 14}" width="${w}" height="12" fill="${fill}"/>`);
      }
      parts.push("</svg>");
      const svg = parts.join("");
      downloadBlob(`panloom-${graph.region_id}.svg`, new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], { type: "image/svg+xml" }));
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    let lastW = 0;
    let lastH = 0;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelAnim();
      const view = viewRef.current;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const world = (x - view.panX) / view.scaleX;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      view.scaleX = Math.min(Math.max(view.scaleX * factor, 1e-9), 40);
      view.panX = x - world * view.scaleX;
      draw();
    };
    let drag: { x: number; y: number; panX: number; panY: number } | null = null;
    const onDown = (event: PointerEvent) => {
      cancelAnim();
      drag = { x: event.clientX, y: event.clientY, panX: viewRef.current.panX, panY: viewRef.current.panY };
      canvas.style.cursor = "grabbing";
      canvas.setPointerCapture(event.pointerId);
    };
    const hoverAt = (clientX: number, clientY: number) => {
      const bounds = canvas.getBoundingClientRect();
      const x = clientX - bounds.left;
      const y = clientY - bounds.top;
      const current = graphRef.current;
      const node =
        hitNode(current, viewRef.current, x, y) ??
        current.nodes.find((item) => item.id === selectedRef.current) ??
        null;
      setTip((prev) => {
        if (!node) return prev ? null : prev;
        if (prev?.node.id === node.id && Math.abs(prev.x - x) < 2 && Math.abs(prev.y - y) < 2) return prev;
        return { node, x, y };
      });
    };
    const onMove = (event: MouseEvent) => {
      if (drag) {
        viewRef.current.panX = drag.panX + event.clientX - drag.x;
        viewRef.current.panY = drag.panY + event.clientY - drag.y;
        draw();
        return;
      }
      hoverAt(event.clientX, event.clientY);
    };
    const onUp = (event: PointerEvent) => {
      if (!drag) return;
      const moved = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
      drag = null;
      canvas.style.cursor = "";
      if (moved < 4) {
        const bounds = canvas.getBoundingClientRect();
        const node = hitNode(graphRef.current, viewRef.current, event.clientX - bounds.left, event.clientY - bounds.top);
        onSelectRef.current(node?.id ?? null);
      }
    };
    const onLeave = () => setTip(null);
    const onDbl = (event: MouseEvent) => {
      const bounds = canvas.getBoundingClientRect();
      const node = hitNode(graphRef.current, viewRef.current, event.clientX - bounds.left, event.clientY - bounds.top);
      if (!node) return;
      const hitPath = allPaths().find((path) => path.nodes.includes(node.id) && !path.faint) ?? allPaths().find((path) => path.nodes.includes(node.id));
      if (hitPath) onPathActivateRef.current?.(hitPath.id);
    };

    const onResize = () => {
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      if (width === lastW && height === lastH) return;
      lastW = width;
      lastH = height;
      const next = targetView();
      if (next) applyView(next, false);
    };
    onResize();
    const observer = new ResizeObserver(onResize);
    observer.observe(parent);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("mousemove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("mouseleave", onLeave);
    canvas.addEventListener("dblclick", onDbl);
    return () => {
      cancelAnim();
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("mouseleave", onLeave);
      canvas.removeEventListener("dblclick", onDbl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph.region_id]);

  useEffect(() => {
    const mini = miniRef.current;
    if (!mini) return;
    let drag: { a: number } | null = null;
    const onDown = (event: PointerEvent) => {
      cancelAnim();
      drag = { a: bpFromMiniX(event.clientX) };
      mini.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      drawMini(mini.clientWidth || 1, palette(), { a: drag.a, b: bpFromMiniX(event.clientX) });
    };
    const onUp = (event: PointerEvent) => {
      if (!drag) return;
      const b = bpFromMiniX(event.clientX);
      const a = drag.a;
      drag = null;
      if (Math.abs(b - a) < 200) jumpToBp(b);
      else fitBpRange(a, b);
    };
    mini.addEventListener("pointerdown", onDown);
    mini.addEventListener("pointermove", onMove);
    mini.addEventListener("pointerup", onUp);
    return () => {
      mini.removeEventListener("pointerdown", onDown);
      mini.removeEventListener("pointermove", onMove);
      mini.removeEventListener("pointerup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph.region_id]);

  useEffect(() => {
    const next = targetView();
    if (!next) return;
    const regionChanged = regionRef.current !== graph.region_id;
    regionRef.current = graph.region_id;
    applyView(next, !regionChanged);
    fittedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, viewWindow]);

  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, tints, risk, highlight, colorMode, paths, hoverPaths, ghostPaths, layout, hoverBubble, graphSource, pathSource, thinEdges]);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => draw());
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tracks = Boolean(bubbles.length || genes.length);
  const gene = tip ? geneOfRef.current[tip.node.id] : undefined;
  const bubble = tip ? bubbleOfRef.current[tip.node.id] : undefined;

  return (
    <div
      className="plate"
      data-track={tracks ? "1" : "0"}
      data-layout={layout}
      data-stack="full"
      data-graph-source={graphSource}
      data-node-count={graph.node_count}
      data-path-source={pathSource}
    >
      <div className="graph-stage">
        <canvas
          ref={canvasRef}
          className="graph-canvas"
          role="img"
          aria-label={graph.reference}
          data-graph={graphSource}
          data-graph-source={graphSource}
          data-node-count={graph.node_count}
          data-path-source={pathSource}
          data-ready="0"
          data-layout={layout}
        />
        {tip ? (
          <div
            className="graph-tip"
            data-surface="graph-tip"
            style={{
              left: Math.max(8, Math.min(tip.x + 12, 420)),
              top: tip.y < 56 ? tip.y + 22 : Math.max(8, tip.y - 88),
            }}
          >
            <p className="mono">
              <strong>{tip.node.id}</strong> · {tip.node.length} bp
            </p>
            <p>
              {tip.node.backbone ? (lang === "zh" ? "主干" : "backbone") : lang === "zh" ? "非主干" : "off-backbone"}
              {tip.node.occupancy != null ? ` · occ=${tip.node.occupancy}` : ""}
            </p>
            {gene ? <p>{gene}</p> : null}
            {bubble ? <p className="mono">{bubble}</p> : null}
            {tip.node.so != null ? (
              <p className="mono">
                {tip.node.so}–{tip.node.so + tip.node.length}
              </p>
            ) : null}
            {tip.node.preview ? <p className="mono graph-tip__seq">{tip.node.preview}</p> : null}
          </div>
        ) : null}
      </div>
      <GeneTrack genes={genes} start={graph.start} end={graph.end} selected={selectedGene} onSelect={onSelectGene ?? (() => undefined)} lang={lang} />
      <DiversityTrack columns={columnStats} selected={selectedBubble} onSelect={onSelectBubble ?? (() => undefined)} onHover={onHoverBubble} lang={lang} />
      <BubbleTrack bubbles={bubbles} selected={selectedBubble ?? null} onSelect={onSelectBubble ?? (() => undefined)} onHover={onHoverBubble} lang={lang} />
      <canvas ref={miniRef} className="minimap" data-surface="minimap" aria-label={lang === "zh" ? "可点总览" : "Clickable minimap"} />
    </div>
  );
});
