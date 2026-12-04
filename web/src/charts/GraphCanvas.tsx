import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { downloadBlob } from "../data/export";
import { BubbleTrack } from "./BubbleTrack";
import { easeZoom, fitView, lerpView, motionOff, ZOOM_MS, type View } from "./viewMotion";

export interface GraphPath {
  id: string;
  color: string;
  nodes: readonly string[];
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

function rectOf(node: ViewNode, view: View) {
  const origin = originOf(node);
  return {
    x: origin * view.scaleX + view.panX,
    y: node.y * view.scaleY + view.panY,
    w: Math.max(node.length * view.scaleX, 2),
    h: 12,
  };
}

function occupancyFill(occupancy: number, navy: string, link: string, mute: string, gold: string): string {
  if (occupancy <= 0) return mute;
  if (occupancy === 1) return gold;
  if (occupancy >= 5) return navy;
  return link;
}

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
    bubbles?: string[];
    selectedBubble?: string | null;
    onSelectBubble?: (id: string | null) => void;
    lang?: "zh" | "en";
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
    bubbles = [],
    selectedBubble = null,
    onSelectBubble,
    lang = "zh",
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
  const regionRef = useRef(graph.region_id);
  const fittedRef = useRef(false);
  const animRef = useRef<number | null>(null);
  graphRef.current = graph;
  selectedRef.current = selected;
  tintsRef.current = tints;
  riskRef.current = risk;
  highlightRef.current = highlight;
  onSelectRef.current = onSelect;
  colorRef.current = colorMode;
  windowRef.current = viewWindow;
  pathsRef.current = paths;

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
      edge: "rgba(29, 63, 102, 0.28)",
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
      return occupancyFill(node.occupancy, colors.navy, colors.link, colors.mute, colors.gold);
    }
    if (colorRef.current === "length") {
      const t = Math.min(1, Math.log1p(node.length) / Math.log1p(40000));
      const r = Math.round(208 + (29 - 208) * t);
      const g = Math.round(208 + (63 - 208) * t);
      const b = Math.round(208 + (102 - 208) * t);
      return `rgb(${r}, ${g}, ${b})`;
    }
    return node.backbone ? colors.navy : colors.link;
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
    const byId = new Map(current.nodes.map((node) => [node.id, node]));
    const pathList = (pathsRef.current ?? []).map((path) => ({ ...path, set: new Set(path.nodes) }));
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.edge;
    ctx.globalAlpha = pathList.length ? 0.18 : 1;
    ctx.beginPath();
    for (const edge of current.edges) {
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
    for (const path of pathList) {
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
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;

    const lit = highlightRef.current;
    let sample: { id: string; x: number; y: number; backbone: boolean; area: number } | null = null;
    for (const node of current.nodes) {
      const box = rectOf(node, view);
      if (box.x > width || box.x + box.w < 0 || box.y > height || box.y + box.h < 0) continue;
      const members = pathList.filter((path) => path.set.has(node.id));
      const faded = pathList.length ? members.length === 0 : lit != null && !lit.has(node.id);
      ctx.globalAlpha = faded ? 0.16 : 1;
      if (members.length >= 2) {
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
      if (node.id === selectedRef.current) {
        ctx.strokeStyle = colors.gold;
        ctx.lineWidth = 2;
        ctx.strokeRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2);
        ctx.lineWidth = 1;
      } else if (members.length === 1) {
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
    canvas.dataset.paths = pathList.map((path) => path.id).join(",");
    canvas.dataset.pathcount = String(pathList.reduce((n, path) => n + path.nodes.length, 0));

    ctx.fillStyle = colors.mute;
    ctx.font = "11px 'IBM Plex Mono', monospace";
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
      ctx.fillText(label, x + 4, height - 6);
    }

    drawMini(width, colors);
    canvas.dataset.ready = "1";
    canvas.dataset.scale = view.scaleX.toExponential(4);
  };

  function drawMini(width: number, colors: ReturnType<typeof palette>) {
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
    const x1 = xOf(left);
    const x2 = xOf(right);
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
    const maxY = Math.max(1, ...current.nodes.map((node) => node.y));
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
      const maxY = Math.max(1, ...graph.nodes.map((n) => n.y));
      const sx = (W - 48) / span;
      const sy = Math.min(28, (H - 48) / (maxY + 2));
      const xOf = (bp: number) => 24 + (bp - start) * sx;
      const parts = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">`,
        `<rect width="${W}" height="${H}" fill="${colors.bg}"/>`,
      ];
      for (const edge of graph.edges) {
        const from = graph.nodes.find((n) => n.id === edge.from);
        const to = graph.nodes.find((n) => n.id === edge.to);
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
    const hit = (clientX: number, clientY: number) => {
      const bounds = canvas.getBoundingClientRect();
      const x = clientX - bounds.left;
      const y = clientY - bounds.top;
      const view = viewRef.current;
      let found: string | null = null;
      let best = Infinity;
      for (const node of graphRef.current.nodes) {
        const box = rectOf(node, view);
        if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
          const area = box.w * box.h;
          if (area < best) {
            best = area;
            found = node.id;
          }
        }
      }
      onSelectRef.current(found);
    };
    const onDown = (event: PointerEvent) => {
      cancelAnim();
      drag = { x: event.clientX, y: event.clientY, panX: viewRef.current.panX, panY: viewRef.current.panY };
      canvas.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      viewRef.current.panX = drag.panX + event.clientX - drag.x;
      viewRef.current.panY = drag.panY + event.clientY - drag.y;
      draw();
    };
    const onUp = (event: PointerEvent) => {
      if (!drag) return;
      const moved = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
      drag = null;
      if (moved < 4) hit(event.clientX, event.clientY);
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
    return () => {
      cancelAnim();
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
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
  }, [selected, tints, risk, highlight, colorMode, paths]);

  return (
    <div className="plate" data-track={bubbles.length ? "1" : "0"}>
      <div className="graph-stage">
        <canvas ref={canvasRef} className="graph-canvas" role="img" aria-label={graph.reference} data-graph="sv" data-ready="0" />
      </div>
      <BubbleTrack bubbles={bubbles} selected={selectedBubble ?? null} onSelect={onSelectBubble ?? (() => undefined)} lang={lang} />
      <canvas ref={miniRef} className="minimap" aria-hidden="true" />
    </div>
  );
});
