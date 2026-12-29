import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { copyText } from "../data/export";
import { downloadFigure } from "../data/figure";
import { CanvasOverlay } from "../workbench/CanvasOverlay";
import { MiniMap, type MiniMapHandle } from "../workbench/MiniMap";
import { ContextMenu, type MenuItem } from "../workbench/ui/Menu";
import { toast } from "../workbench/ui/toast";
import { useBenchUi } from "../workbench/ui/benchUi";
import { useLayerStore } from "../workbench/ui/layerStore";
import { BubbleTrack } from "./BubbleTrack";
import { DiversityTrack, type ColumnStat } from "./DiversityTrack";
import { GeneTrack, type GeneBlock } from "./GeneTrack";
import { clampScale, panXToCenter, placeTip } from "./minimapMath";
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
  exportSvg: () => Promise<void>;
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  zoomToSelected: () => void;
  panTo: (bp: number, animate?: boolean) => void;
}

let tokenCache: { theme: string; values: Map<string, string> } | null = null;

function token(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const theme = document.documentElement.getAttribute("data-theme") ?? "";
  if (!tokenCache || tokenCache.theme !== theme) tokenCache = { theme, values: new Map() };
  const hit = tokenCache.values.get(name);
  if (hit !== undefined) return hit;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  tokenCache.values.set(name, value);
  return value;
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

function nodeH(view: View): number {
  return Math.max(6, view.scaleY * 0.62);
}

function rectOf(node: ViewNode, view: View) {
  const origin = originOf(node);
  return {
    x: origin * view.scaleX + view.panX,
    y: node.y * view.scaleY + view.panY,
    w: Math.max(node.length * view.scaleX, 2),
    h: nodeH(view),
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

function pathThrough(paths: GraphPath[], nodeId: string): GraphPath | null {
  return paths.find((path) => !path.faint && path.nodes.includes(nodeId)) ?? paths.find((path) => path.nodes.includes(nodeId)) ?? null;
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
    onPickA?: (id: string) => void;
    onPickB?: (id: string) => void;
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
    onPickA,
    onPickB,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const miniHandle = useRef<MiniMapHandle>(null);
  const showMinimap = useLayerStore((s) => s.showMinimap);
  const showGenes = useLayerStore((s) => s.showGenes);
  const showBubbles = useLayerStore((s) => s.showBubbles);
  const showDiversity = useLayerStore((s) => s.showDiversity);
  const layerGhosts = useLayerStore((s) => s.ghosts);
  const layerIsolate = useLayerStore((s) => s.isolate);
  const addMark = useBenchUi((s) => s.addMark);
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
  const hoverIdRef = useRef<string | null>(null);
  const pulseAtRef = useRef(0);
  const pulseRafRef = useRef<number | null>(null);
  const onPickARef = useRef(onPickA);
  const onPickBRef = useRef(onPickB);
  const [tip, setTip] = useState<{ node: ViewNode; left: number; top: number } | null>(null);
  const tipElRef = useRef<HTMLDivElement | null>(null);
  const tipSizeRef = useRef({ w: 220, h: 92 });
  const [menu, setMenu] = useState<{ x: number; y: number; node: ViewNode; path: GraphPath | null } | null>(null);
  const [hitSample, setHitSample] = useState<{ id: string; x: number; y: number } | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const samplePubRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const readyPubRef = useRef(false);
  const pointerHoverRef = useRef<(event: MouseEvent) => void>(() => undefined);
  graphRef.current = graph;
  selectedRef.current = selected;
  tintsRef.current = tints;
  riskRef.current = risk;
  highlightRef.current = highlight;
  onSelectRef.current = onSelect;
  colorRef.current = colorMode;
  windowRef.current = viewWindow;
  pathsRef.current = paths;
  hoverPathsRef.current = layerIsolate ? [] : hoverPaths;
  ghostPathsRef.current = layerGhosts && !layerIsolate ? ghostPaths : [];
  layoutRef.current = layout;
  hoverBubbleRef.current = hoverBubble;
  geneOfRef.current = geneOf;
  bubbleOfRef.current = bubbleOf;
  onPathActivateRef.current = onPathActivate;
  thinEdgesRef.current = thinEdges;
  onPickARef.current = onPickA;
  onPickBRef.current = onPickB;

  function palette() {
    return {
      navy: token("--navy", "#3a5a96"),
      link: token("--link", "#3a5a96"),
      gold: token("--gold", "#c45d78"),
      mute: token("--mute", "#3d5474"),
      rule: token("--rule", "#dce4ee"),
      bg: token("--bg", "#ffffff"),
      ink: token("--ink", "#1a2f5c"),
      madder: token("--madder", "#d47a90"),
      occLow: token("--occ-low", "#e8eef6"),
      occMid: token("--occ-mid", "#8aabc6"),
      occHigh: token("--occ-high", "#3a5a96"),
      edge: token("--edge", "rgba(58, 90, 150, 0.28)"),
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
    ctx.lineWidth = path.faint ? Math.max(2, nodeH(view) * 0.12) : Math.max(4, nodeH(view) * 0.18);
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

  const drawRafRef = useRef<number | null>(null);
  // Coalesce bursts (pointer moves, wheel, observers) into one paint per frame.
  const draw = () => {
    if (drawRafRef.current != null) return;
    drawRafRef.current = requestAnimationFrame(() => {
      drawRafRef.current = null;
      drawNow();
    });
  };
  const drawNow = () => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const ratio = window.devicePixelRatio || 1;
    const width = parent.clientWidth || 1;
    const height = Math.max(parent.clientHeight, 1);
    const pxW = Math.max(1, Math.floor(width * ratio));
    const pxH = Math.max(1, Math.floor(height * ratio));
    if (canvas.width !== pxW) canvas.width = pxW;
    if (canvas.height !== pxH) canvas.height = pxH;
    const cssW = `${width}px`;
    const cssH = `${height}px`;
    if (canvas.style.width !== cssW) canvas.style.width = cssW;
    if (canvas.style.height !== cssH) canvas.style.height = cssH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.dataset.bases = "0";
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
    ctx.globalAlpha = layerIsolate && pathList.length ? 0.12 : 1;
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
        const offset = (index - (pathList.length - 1) / 2) * Math.max(3.2, nodeH(view) * 0.14);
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
    const noteSample = (node: ViewNode, box: { x: number; y: number; w: number; h: number }) => {
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      if (cx < 0 || cx > width || cy < 0 || cy > height) return;
      const area = box.w * box.h;
      const betterFork = sample?.backbone && !node.backbone;
      const smaller = sample != null && node.backbone === sample.backbone && area < sample.area;
      if (!sample || betterFork || smaller) {
        sample = { id: node.id, x: cx, y: cy, backbone: node.backbone, area };
      }
    };
    for (const node of current.nodes) {
      const box = rectOf(node, view);
      if (box.x > width || box.x + box.w < 0 || box.y > height || box.y + box.h < 0) continue;
      noteSample(node, box);
      if (dense && box.w < 0.45 && node.id !== selectedRef.current) {
        ctx.fillStyle = fillOf(node, colors);
        ctx.fillRect(box.x, box.y, Math.max(box.w, 1), Math.max(2, Math.min(box.h, 5)));
        continue;
      }
      const members = pathList.filter((path) => path.set.has(node.id) && !path.faint);
      const faded = layerIsolate
        ? pathList.some((path) => !path.faint)
          ? members.length === 0
          : lit != null && !lit.has(node.id)
        : false;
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
      if (node.id !== selectedRef.current && !tubes && members.length === 1) {
        ctx.strokeStyle = members[0]?.color ?? colors.navy;
        ctx.strokeRect(box.x, box.y, box.w, box.h);
      }
      const seq = node.preview ?? "";
      const baseW = seq.length ? box.w / seq.length : 0;
      if (seq && baseW >= 7 && box.h >= 14) {
        canvas.dataset.bases = "1";
        const size = Math.max(9, Math.min(12, Math.floor(box.h * 0.62)));
        ctx.font = `${size}px 'IBM Plex Mono', ui-monospace, monospace`;
        ctx.fillStyle = node.backbone ? colors.bg : colors.ink;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const y = box.y + box.h / 2;
        for (let i = 0; i < seq.length; i += 1) {
          ctx.fillText(seq[i] ?? "", box.x + (i + 0.5) * baseW, y);
        }
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
      } else if (box.w >= 56) {
        ctx.font = "11px 'IBM Plex Mono', ui-monospace, monospace";
        const label = node.id;
        if (ctx.measureText(label).width + 6 <= box.w) {
          ctx.fillStyle = node.backbone ? colors.bg : colors.ink;
          ctx.textBaseline = "alphabetic";
          ctx.fillText(label, box.x + 3, box.y + Math.min(box.h - 4, Math.max(12, box.h * 0.62)));
        }
      }
      ctx.globalAlpha = 1;
    }
    // These outlines sit outside the node. Drawing them here keeps later nodes from covering the frame.
    const hoverId = hoverIdRef.current;
    for (const node of current.nodes) {
      const selectedNow = node.id === selectedRef.current;
      const hovered = node.id === hoverId || Boolean(hoverMembers?.has(node.id));
      const singleton = node.occupancy === 1 && colorRef.current === "occupancy";
      if (!selectedNow && !hovered && !singleton) continue;
      const box = rectOf(node, view);
      if (box.x > width || box.x + box.w < 0 || box.y > height || box.y + box.h < 0) continue;
      if (singleton && !selectedNow) {
        ctx.strokeStyle = colors.gold;
        ctx.lineWidth = 1;
        ctx.strokeRect(box.x + 0.5, box.y + 0.5, Math.max(box.w - 1, 0.5), Math.max(box.h - 1, 0.5));
      }
      if (hovered && !selectedNow) {
        ctx.strokeStyle = colors.gold;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(box.x - 1.5, box.y - 1.5, box.w + 3, box.h + 3);
        ctx.globalAlpha = 1;
      }
      if (selectedNow) {
        ctx.strokeStyle = colors.gold;
        ctx.lineWidth = 2;
        ctx.strokeRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2);
        const pulseT = (performance.now() - pulseAtRef.current) / 600;
        if (pulseT >= 0 && pulseT < 1 && !motionOff()) {
          ctx.globalAlpha = 0.85 * (1 - pulseT);
          ctx.lineWidth = 2 + 3 * pulseT;
          const grow = 2 + 6 * pulseT;
          ctx.strokeRect(box.x - grow, box.y - grow, box.w + grow * 2, box.h + grow * 2);
          ctx.globalAlpha = 1;
        }
      }
      ctx.lineWidth = 1;
    }
    if (!sample && current.nodes.length) {
      const fallback =
        current.nodes.find((item) => item.id === selectedRef.current) ??
        current.nodes.find((item) => !item.backbone) ??
        current.nodes[0];
      if (fallback) {
        const box = rectOf(fallback, view);
        const x = Math.min(Math.max(Math.round(box.x + box.w / 2), 4), Math.max(width - 4, 4));
        const y = Math.min(Math.max(Math.round(box.y + box.h / 2), 4), Math.max(height - 4, 4));
        sample = { id: fallback.id, x, y, backbone: fallback.backbone, area: box.w * box.h };
      }
    }
    const nextHit = sample ? { id: sample.id, x: Math.round(sample.x), y: Math.round(sample.y) } : null;
    if (nextHit) {
      canvas.dataset.sampleId = nextHit.id;
      canvas.dataset.sampleX = String(nextHit.x);
      canvas.dataset.sampleY = String(nextHit.y);
      const prevHit = samplePubRef.current;
      if (prevHit?.id !== nextHit.id || prevHit.x !== nextHit.x || prevHit.y !== nextHit.y) {
        samplePubRef.current = nextHit;
        setHitSample(nextHit);
      }
    }
    canvas.dataset.paths = pathList.filter((path) => !path.faint).map((path) => path.id).join(",");
    canvas.dataset.pathcount = String(pathList.filter((path) => !path.faint).reduce((n, path) => n + path.nodes.length, 0));
    canvas.dataset.layout = layoutRef.current;
    canvas.dataset.graph = graphSource;
    canvas.dataset.graphSource = graphSource;
    canvas.dataset.nodeCount = String(current.node_count);
    canvas.dataset.pathSource = pathSource;

    ctx.fillStyle = colors.ink;
    ctx.font = "12px 'IBM Plex Mono', ui-monospace, monospace";
    const start = current.start;
    const end = current.end;
    const span = Math.max(end - start, 1);
    // Ticks follow the zoom: at least 96 px apart, only across what is on screen.
    const rough = 96 / Math.max(view.scaleX, 1e-12);
    const power = 10 ** Math.floor(Math.log10(Math.max(rough, 1)));
    const step = [1, 2, 5, 10].map((m) => m * power).find((value) => value >= rough) ?? power * 10;
    const digits = step >= 10_000 ? 2 : step >= 1000 ? 3 : step >= 100 ? 4 : step >= 10 ? 5 : 6;
    const first = Math.ceil(Math.max(start, -view.panX / view.scaleX) / step) * step;
    const last = Math.min(end, (width - view.panX) / view.scaleX, start + span);
    for (let bp = first; bp <= last; bp += step) {
      const x = bp * view.scaleX + view.panX;
      if (x < 0 || x > width) continue;
      ctx.strokeStyle = colors.rule;
      ctx.beginPath();
      ctx.moveTo(x, height - 22);
      ctx.lineTo(x, height - 14);
      ctx.stroke();
      const label =
        current.region_id === "ecoli"
          ? `${(bp / 1000).toFixed(step >= 1000 ? 0 : 2)} kb`
          : `${(bp / 1_000_000).toFixed(digits)} Mb`;
      if (x > 40 && x < width - 48) ctx.fillText(label, x + 4, height - 8);
    }

    miniHandle.current?.redraw(view, width);
    canvas.dataset.ready = "1";
    canvas.dataset.scale = view.scaleX.toExponential(4);
    if (!readyPubRef.current) {
      readyPubRef.current = true;
      setCanvasReady(true);
    }
  };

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

  function panToBp(bp: number, animate = true) {
    const parent = canvasRef.current?.parentElement;
    if (!parent) return;
    const next = { ...viewRef.current, panX: panXToCenter(bp, viewRef.current.scaleX, parent.clientWidth) };
    applyView(next, animate);
  }

  function zoomBy(factor: number) {
    const parent = canvasRef.current?.parentElement;
    if (!parent) return;
    const view = viewRef.current;
    const x = parent.clientWidth / 2;
    const world = (x - view.panX) / view.scaleX;
    const scaleX = clampScale(view.scaleX * factor);
    applyView({ ...view, scaleX, panX: x - world * scaleX }, true);
  }

  function fitNow() {
    const next = targetView();
    if (next) applyView(next, true);
  }

  function zoomSelectedNode() {
    const parent = canvasRef.current?.parentElement;
    const id = selectedRef.current;
    const node = id ? graphRef.current.nodes.find((item) => item.id === id) : null;
    if (!parent || !node) {
      fitNow();
      return;
    }
    const origin = originOf(node);
    const pad = Math.max(node.length * 4, graphRef.current.region_id === "ecoli" ? 8000 : 4000);
    const maxY = maxOf(graphRef.current.nodes.map((item) => item.y), 1);
    applyView(fitView(origin - pad, origin + node.length + pad, maxY, parent.clientWidth, parent.clientHeight), true);
  }

  const figureInput = () => ({
    graph,
    tints: tintsRef.current,
    risk: riskRef.current,
    colorMode: colorRef.current,
    paths: pathsRef.current,
  });

  useImperativeHandle(ref, () => ({
    async exportPng() {
      await downloadFigure("png", figureInput());
    },
    async exportSvg() {
      await downloadFigure("svg", figureInput());
    },
    zoomIn() {
      zoomBy(1.25);
    },
    zoomOut() {
      zoomBy(1 / 1.25);
    },
    fit() {
      fitNow();
    },
    zoomToSelected() {
      zoomSelectedNode();
    },
    panTo(bp, animate = true) {
      panToBp(bp, animate);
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
      view.scaleX = clampScale(view.scaleX * factor);
      view.panX = x - world * view.scaleX;
      draw();
    };
    let drag: { x: number; y: number; panX: number; panY: number } | null = null;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      cancelAnim();
      drag = { x: event.clientX, y: event.clientY, panX: viewRef.current.panX, panY: viewRef.current.panY };
      canvas.classList.add("is-grabbing");
      canvas.classList.remove("is-over");
      canvas.setPointerCapture(event.pointerId);
    };
    const hoverAt = (x: number, y: number, viewW: number, viewH: number) => {
      let node = hitNode(graphRef.current, viewRef.current, x, y, 16);
      const snap = samplePubRef.current;
      if (!node && snap && Math.hypot(x - snap.x, y - snap.y) <= 20) {
        node = graphRef.current.nodes.find((item) => item.id === snap.id) ?? null;
      }
      const nextId = node?.id ?? null;
      if (hoverIdRef.current !== nextId) {
        hoverIdRef.current = nextId;
        canvas.classList.toggle("is-over", Boolean(nextId));
        if (nextId) draw();
      }
      setTip((prev) => {
        if (!node) return prev;
        const box = rectOf(node, viewRef.current);
        const size = tipSizeRef.current;
        const pos = placeTip(box, size.w, size.h, viewW, viewH);
        if (prev?.node.id === node.id && Math.abs(prev.left - pos.left) < 2 && Math.abs(prev.top - pos.top) < 2) return prev;
        return { node, left: pos.left, top: pos.top };
      });
    };
    const onMove = (event: MouseEvent) => {
      if (document.body.classList.contains("guide-on")) {
        if (hoverIdRef.current) {
          hoverIdRef.current = null;
          canvas.classList.remove("is-over");
          draw();
        }
        setTip(null);
        return;
      }
      if (drag) {
        viewRef.current.panX = drag.panX + event.clientX - drag.x;
        viewRef.current.panY = drag.panY + event.clientY - drag.y;
        draw();
        return;
      }
      const bounds = canvas.getBoundingClientRect();
      const fromCanvas = event.target === canvas || canvas.contains(event.target as Node);
      const x = fromCanvas && Number.isFinite(event.offsetX) ? event.offsetX : event.clientX - bounds.left;
      const y = fromCanvas && Number.isFinite(event.offsetY) ? event.offsetY : event.clientY - bounds.top;
      const inside = x >= 0 && y >= 0 && x <= bounds.width && y <= bounds.height;
      if (!inside) return;
      hoverAt(x, y, bounds.width, bounds.height);
    };
    pointerHoverRef.current = onMove;
    const onUp = (event: PointerEvent) => {
      if (!drag) return;
      const moved = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
      drag = null;
      canvas.classList.remove("is-grabbing");
      if (moved < 4) {
        const bounds = canvas.getBoundingClientRect();
        const node = hitNode(graphRef.current, viewRef.current, event.clientX - bounds.left, event.clientY - bounds.top);
        onSelectRef.current(node?.id ?? null);
      }
      onMove(event);
    };
    const onLeave = (event: MouseEvent) => {
      if (event.clientX < 2 && event.clientY < 2) return;
      const next = event.relatedTarget;
      if (next instanceof Node && canvas.parentElement?.contains(next)) return;
      const bounds = canvas.getBoundingClientRect();
      if (
        event.clientX >= bounds.left &&
        event.clientX <= bounds.right &&
        event.clientY >= bounds.top &&
        event.clientY <= bounds.bottom
      ) {
        return;
      }
      hoverIdRef.current = null;
      canvas.classList.remove("is-over", "is-grabbing");
      setTip(null);
      draw();
    };
    const onContext = (event: MouseEvent) => {
      event.preventDefault();
      const bounds = canvas.getBoundingClientRect();
      const node = hitNode(graphRef.current, viewRef.current, event.clientX - bounds.left, event.clientY - bounds.top);
      if (!node) {
        setMenu(null);
        return;
      }
      onSelectRef.current(node.id);
      setMenu({ x: event.clientX, y: event.clientY, node, path: pathThrough(allPaths(), node.id) });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.target !== canvas) return;
      const view = viewRef.current;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        view.panX += 48;
        draw();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        view.panX -= 48;
        draw();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        view.panY += 32;
        draw();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        view.panY -= 32;
        draw();
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomBy(1.25);
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomBy(1 / 1.25);
      } else if (event.key === "0") {
        event.preventDefault();
        fitNow();
      }
    };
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
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    canvas.addEventListener("dblclick", onDbl);
    canvas.addEventListener("contextmenu", onContext);
    canvas.addEventListener("keydown", onKey);
    return () => {
      cancelAnim();
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("dblclick", onDbl);
      canvas.removeEventListener("contextmenu", onContext);
      canvas.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph.region_id]);

  useEffect(() => {
    if (!selected) return;
    pulseAtRef.current = performance.now();
    if (motionOff()) {
      draw();
      return;
    }
    const tick = () => {
      draw();
      if (performance.now() - pulseAtRef.current < 600) {
        pulseRafRef.current = requestAnimationFrame(tick);
      } else {
        pulseRafRef.current = null;
      }
    };
    pulseRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (pulseRafRef.current != null) cancelAnimationFrame(pulseRafRef.current);
      pulseRafRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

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
  }, [selected, tints, risk, highlight, colorMode, paths, hoverPaths, ghostPaths, layout, hoverBubble, graphSource, pathSource, thinEdges, layerGhosts, layerIsolate, showMinimap]);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => draw());
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const geneOn = showGenes;
  const divOn = showDiversity;
  const bubbleOn = showBubbles;
  const tracks = Boolean((geneOn && genes.length) || (bubbleOn && bubbles.length) || (divOn && columnStats.length));
  const stack = geneOn && divOn && bubbleOn;
  const gene = tip ? geneOfRef.current[tip.node.id] : undefined;
  const bubble = tip ? bubbleOfRef.current[tip.node.id] : undefined;
  useLayoutEffect(() => {
    const el = tipElRef.current;
    const canvas = canvasRef.current;
    if (!tip || !el || !canvas) return;
    const width = el.offsetWidth;
    const height = el.offsetHeight;
    tipSizeRef.current = { w: width, h: height };
    const box = rectOf(tip.node, viewRef.current);
    const pos = placeTip(box, width, height, canvas.clientWidth, canvas.clientHeight);
    if (Math.abs(pos.left - tip.left) > 0.5 || Math.abs(pos.top - tip.top) > 0.5) {
      setTip({ node: tip.node, left: pos.left, top: pos.top });
    }
  }, [tip]);
  const zh = lang === "zh";
  const menuItems: MenuItem[] = menu
    ? [
        {
          key: "pick-a",
          label: zh ? "选为 A" : "Set as A",
          icon: "flag",
          disabled: !menu.path,
          onSelect: () => {
            if (menu.path) onPickARef.current?.(menu.path.id);
          },
        },
        {
          key: "pick-b",
          label: zh ? "选为 B" : "Set as B",
          icon: "flag",
          disabled: !menu.path,
          onSelect: () => {
            if (menu.path) onPickBRef.current?.(menu.path.id);
          },
        },
        { key: "sep-1", label: "", separator: true },
        {
          key: "zoom",
          label: zh ? "缩放到此节点" : "Zoom to node",
          icon: "target",
          onSelect: () => {
            onSelectRef.current(menu.node.id);
            zoomSelectedNode();
          },
        },
        {
          key: "copy",
          label: zh ? "复制节点 ID" : "Copy node ID",
          icon: "copy",
          onSelect: () => {
            void copyText(menu.node.id).then((ok) => {
              toast(ok ? (zh ? `已复制 ${menu.node.id}` : `Copied ${menu.node.id}`) : zh ? "复制失败" : "Copy failed", ok ? "ok" : "warn");
            });
          },
        },
        {
          key: "matrix",
          label: zh ? "在矩阵中定位" : "Locate in matrix",
          icon: "grid",
          disabled: !bubbleOfRef.current[menu.node.id],
          onSelect: () => {
            const col = bubbleOfRef.current[menu.node.id];
            if (col) onSelectBubble?.(col);
          },
        },
        {
          key: "mark",
          label: zh ? "加书签" : "Bookmark",
          icon: "bookmark",
          onSelect: () => {
            addMark({ kind: "node", id: menu.node.id, label: menu.node.id });
            toast(zh ? `已加书签 ${menu.node.id}` : `Bookmarked ${menu.node.id}`, "ok");
          },
        },
      ]
    : [];

  return (
    <div
      className="plate"
      data-track={tracks ? "1" : "0"}
      data-layout={layout}
      data-stack={stack ? "full" : undefined}
      data-minimap={showMinimap ? "1" : "0"}
      data-graph-source={graphSource}
      data-node-count={graph.node_count}
      data-path-source={pathSource}
    >
      {showMinimap ? (
        <div className="wb-minimap-row">
          <MiniMap
            ref={miniHandle}
            graph={graph}
            genes={geneOn ? genes : []}
            lang={lang}
            onCenter={(bp) => panToBp(bp, true)}
            onPanDelta={(delta) => {
              viewRef.current.panX -= delta * viewRef.current.scaleX;
              draw();
            }}
          />
        </div>
      ) : null}
      <div className="graph-stage">
        <canvas
          ref={canvasRef}
          className="graph-canvas"
          role="img"
          tabIndex={0}
          aria-label={graph.reference}
          data-graph={graphSource}
          data-graph-source={graphSource}
          data-node-count={graph.node_count}
          data-path-source={pathSource}
          data-ready={canvasReady ? "1" : "0"}
          data-layout={layout}
          data-sample-id={hitSample?.id}
          data-sample-x={hitSample ? String(hitSample.x) : undefined}
          data-sample-y={hitSample ? String(hitSample.y) : undefined}
        />
        {tip ? (
          <div
            ref={tipElRef}
            className="graph-tip"
            data-surface="graph-tip"
            style={{ left: tip.left, top: tip.top }}
          >
            <p className="mono">
              <strong>{tip.node.id}</strong> · {tip.node.length} bp
            </p>
            <p>
              {tip.node.backbone ? (zh ? "主干" : "backbone") : zh ? "非主干" : "off-backbone"}
              {tip.node.occupancy != null ? ` · occ=${tip.node.occupancy}` : ""}
            </p>
            {gene ? <p>{gene}</p> : null}
            {bubble ? <p className="mono">{bubble}</p> : null}
            {tip.node.so != null ? (
              <p className="mono">
                {tip.node.so}–{tip.node.so + tip.node.length}
              </p>
            ) : null}
            {tip.node.preview ? (
              <p className="mono graph-tip__seq">
                {tip.node.preview}
                {tip.node.preview.length < tip.node.length
                  ? zh
                    ? ` · 预览前 ${tip.node.preview.length} bp / 节点 ${tip.node.length} bp`
                    : ` · preview ${tip.node.preview.length} bp of ${tip.node.length}`
                  : ""}
              </p>
            ) : null}
          </div>
        ) : null}
        <CanvasOverlay
          colorMode={colorMode}
          genes={genes}
          lang={lang}
          onZoomIn={() => zoomBy(1.25)}
          onZoomOut={() => zoomBy(1 / 1.25)}
          onFit={fitNow}
        />
        {menu ? (
          <ContextMenu
            x={menu.x}
            y={menu.y}
            items={menuItems}
            onClose={() => setMenu(null)}
          />
        ) : null}
      </div>
      {geneOn ? (
        <GeneTrack genes={genes} start={graph.start} end={graph.end} selected={selectedGene} onSelect={onSelectGene ?? (() => undefined)} lang={lang} />
      ) : null}
      {divOn ? (
        <DiversityTrack columns={columnStats} selected={selectedBubble} onSelect={onSelectBubble ?? (() => undefined)} onHover={onHoverBubble} lang={lang} />
      ) : null}
      {bubbleOn ? (
        <BubbleTrack bubbles={bubbles} selected={selectedBubble ?? null} onSelect={onSelectBubble ?? (() => undefined)} onHover={onHoverBubble} lang={lang} />
      ) : null}
    </div>
  );
});
