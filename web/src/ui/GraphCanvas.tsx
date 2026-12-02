import { useEffect, useRef } from "react";
import type { Glyph } from "../model/zoom";
import type { ViewGraph } from "./regionGraph";

type PerfWindow = Window & {
  __panloomDraws?: number[];
  __panloomFirstPaint?: number;
};

const BACKBONE = "#9ebbd4";
const ALT = "#e39a56";
const EDGE = "rgba(183, 192, 200, 0.45)";
const SELECTED = "#f6f3eb";

export function GraphCanvas({
  graph,
  selected,
  onSelect,
  glyphs = [],
  highlight = null,
  viewWindow = null,
  fillDepth = false,
  onView,
  risk = null,
  tints = null,
}: {
  graph: ViewGraph;
  selected: string | null;
  onSelect: (id: string | null) => void;
  glyphs?: Glyph[];
  highlight?: ReadonlySet<string> | null;
  viewWindow?: { start: number; end: number } | null;
  fillDepth?: boolean;
  onView?: (range: { start: number; end: number }) => void;
  risk?: Record<string, number> | null;
  tints?: Record<string, string> | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef({ panX: 24, panY: 0, scaleX: 1, scaleY: 16 });
  const graphRef = useRef(graph);
  const selectedRef = useRef(selected);
  const glyphsRef = useRef(glyphs);
  const highlightRef = useRef(highlight);
  const onViewRef = useRef(onView);
  const riskRef = useRef(risk);
  const tintsRef = useRef(tints);
  graphRef.current = graph;
  selectedRef.current = selected;
  glyphsRef.current = glyphs;
  highlightRef.current = highlight;
  onViewRef.current = onView;
  riskRef.current = risk;
  tintsRef.current = tints;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;

    const fit = () => {
      const width = parent.clientWidth;
      const start = viewWindow?.start ?? graph.start;
      const end = viewWindow?.end ?? graph.end;
      const span = Math.max(end - (start - 1), 1);
      const visibleNodes = graph.nodes.filter((node) => inWindow(node, start, end));
      const visibleGlyphs = glyphs.filter((glyph) => glyph.end >= start && glyph.start <= end);
      const depthNodes = visibleNodes.length ? visibleNodes : graph.nodes;
      const depthGlyphs = visibleGlyphs.length ? visibleGlyphs : glyphs;
      const maxY = Math.max(1, ...depthNodes.map((node) => node.y), ...depthGlyphs.map((glyph) => glyph.depth));
      viewRef.current.scaleX = Math.max((width - 48) / span, 0.0001);
      if (fillDepth) {
        const row = 22;
        const height = Math.max(160, Math.round((maxY + 3) * row + 40));
        parent.style.minHeight = `${height}px`;
        parent.style.height = `${height}px`;
        parent.style.flexGrow = "0";
        parent.style.flexShrink = "0";
        viewRef.current.scaleY = row;
      } else {
        parent.style.minHeight = "";
        parent.style.height = "";
        parent.style.flexGrow = "";
        parent.style.flexShrink = "";
        viewRef.current.scaleY = Math.max(8, Math.min(28, (parent.clientHeight - 48) / (maxY + 2)));
      }
      viewRef.current.panX = 24 - (start - 1) * viewRef.current.scaleX;
      viewRef.current.panY = 20;
      draw();
      report();
    };

    const report = () => {
      const fn = onViewRef.current;
      if (!fn) return;
      const width = parent.clientWidth;
      const view = viewRef.current;
      const current = graphRef.current;
      const left = (0 - view.panX) / view.scaleX;
      const right = (width - view.panX) / view.scaleX;
      const start = Math.max(current.start, Math.floor(left) + 1);
      const end = Math.min(current.end, Math.max(start, Math.ceil(right)));
      fn({ start, end });
    };

    const draw = () => {
      const started = performance.now();
      const ratio = window.devicePixelRatio || 1;
      const width = parent.clientWidth;
      const height = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * ratio));
      canvas.height = Math.max(1, Math.floor(height * ratio));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const view = viewRef.current;
      const current = graphRef.current;
      const byId = new Map(current.nodes.map((node) => [node.id, node]));
      ctx.lineWidth = 1;
      ctx.strokeStyle = EDGE;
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
      paintNodes(ctx, current.nodes, view, selectedRef.current, highlightRef.current, width, height, riskRef.current);
      paintGlyphs(ctx, glyphsRef.current, view, selectedRef.current, width, height);
      markPaint(canvas, started);
    };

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
      for (const glyph of glyphsRef.current) {
        const box = glyphBox(glyph, view);
        if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h && box.w * box.h < best) {
          best = box.w * box.h;
          found = glyph.id;
        }
      }
      onSelect(found);
    };

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const view = viewRef.current;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const world = (x - view.panX) / view.scaleX;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      view.scaleX = Math.min(Math.max(view.scaleX * factor, 1e-6), 20);
      view.panX = x - world * view.scaleX;
      draw();
      report();
    };
    let drag: { x: number; y: number; panX: number; panY: number } | null = null;
    const onDown = (event: PointerEvent) => {
      drag = { x: event.clientX, y: event.clientY, panX: viewRef.current.panX, panY: viewRef.current.panY };
      canvas.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (!drag) return;
      viewRef.current.panX = drag.panX + event.clientX - drag.x;
      viewRef.current.panY = drag.panY + event.clientY - drag.y;
      draw();
      report();
    };
    const onUp = (event: PointerEvent) => {
      if (!drag) return;
      const moved = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
      drag = null;
      if (moved < 4) hit(event.clientX, event.clientY);
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(parent);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      parent.style.minHeight = "";
      parent.style.height = "";
      parent.style.flexGrow = "";
      parent.style.flexShrink = "";
    };
  }, [fillDepth, graph, glyphs, viewWindow, onSelect]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const started = performance.now();
    const ratio = window.devicePixelRatio || 1;
    const width = parent.clientWidth;
    const height = parent.clientHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = Math.max(1, Math.floor(width * ratio));
    canvas.height = Math.max(1, Math.floor(height * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const view = viewRef.current;
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    ctx.strokeStyle = EDGE;
    ctx.beginPath();
    for (const edge of graph.edges) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to) continue;
      const a = rectOf(from, view);
      const b = rectOf(to, view);
      ctx.moveTo(a.x + a.w / 2, a.y + a.h / 2);
      ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
    }
    ctx.stroke();
    paintNodes(ctx, graph.nodes, view, selected, highlight, width, height, risk, tints);
    paintGlyphs(ctx, glyphs, view, selected, width, height);
    markPaint(canvas, started);
  }, [selected, graph, glyphs, highlight, risk, tints]);

  return (
    <canvas
      ref={canvasRef}
      className="graph-canvas"
      role="img"
      aria-label={graph.reference}
      data-surface="graph"
      data-ready="0"
      data-graph="sv"
    />
  );
}

function markPaint(canvas: HTMLCanvasElement, started: number) {
  const elapsed = performance.now() - started;
  const perf = window as PerfWindow;
  if (!perf.__panloomDraws) perf.__panloomDraws = [];
  perf.__panloomDraws.push(elapsed);
  if (perf.__panloomFirstPaint == null) perf.__panloomFirstPaint = performance.now();
  canvas.dataset.ready = "1";
}

function paintNodes(
  ctx: CanvasRenderingContext2D,
  nodes: ViewGraph["nodes"],
  view: { panX: number; panY: number; scaleX: number; scaleY: number },
  selected: string | null,
  highlight: ReadonlySet<string> | null | undefined,
  width: number,
  height: number,
  risk: Record<string, number> | null,
  tints?: Record<string, string> | null,
) {
  for (const node of nodes) {
    const box = rectOf(node, view);
    if (box.x > width || box.x + box.w < 0 || box.y > height || box.y + box.h < 0) continue;
    const dim = highlight != null && !highlight.has(node.id);
    ctx.globalAlpha = dim ? 0.18 : 1;
    const score = risk?.[node.id];
    ctx.fillStyle = score != null ? riskFill(score) : tints?.[node.id] ?? fillOf(node);
    ctx.fillRect(box.x, box.y, box.w, box.h);
    if (score != null && score >= 0.5) {
      hatch(ctx, box);
    }
    if (node.occupancy === 1 && score == null) {
      ctx.strokeStyle = ALT;
      ctx.strokeRect(box.x, box.y, box.w, box.h);
    }
    if (node.id === selected) {
      ctx.strokeStyle = SELECTED;
      ctx.strokeRect(box.x - 1, box.y - 1, box.w + 2, box.h + 2);
    }
    ctx.globalAlpha = 1;
  }
}

function riskFill(score: number) {
  const t = Math.max(0, Math.min(1, score));
  return `rgba(227, 154, 86, ${0.12 + 0.72 * t})`;
}

function hatch(ctx: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  ctx.strokeStyle = "rgba(246, 243, 235, 0.55)";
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

function originOf(node: ViewGraph["nodes"][number]) {
  return node.backbone && node.so != null ? node.so : node.x;
}

function inWindow(node: ViewGraph["nodes"][number], start: number, end: number) {
  const left = originOf(node);
  return left < end && left + node.length > start - 1;
}

function fillOf(node: ViewGraph["nodes"][number]) {
  if (node.occupancy != null) {
    if (node.occupancy === 0) return "rgba(110, 110, 110, 0.55)";
    if (node.occupancy >= 5) return BACKBONE;
    if (node.occupancy >= 2) return ALT;
    return "rgba(227, 154, 86, 0.16)";
  }
  return node.backbone ? BACKBONE : ALT;
}

function rectOf(
  node: ViewGraph["nodes"][number],
  view: { panX: number; panY: number; scaleX: number; scaleY: number },
) {
  const origin = originOf(node);
  const width = Math.max(node.length * view.scaleX, 2);
  return {
    x: origin * view.scaleX + view.panX,
    y: node.y * view.scaleY + view.panY,
    w: width,
    h: 12,
  };
}

function glyphBox(glyph: Glyph, view: { panX: number; panY: number; scaleX: number; scaleY: number }) {
  const span = Math.max(glyph.end - glyph.start, 1);
  return {
    x: glyph.start * view.scaleX + view.panX,
    y: glyph.depth * view.scaleY + view.panY,
    w: glyph.kind === "tip" ? 8 : Math.max(span * view.scaleX, 4),
    h: 12,
  };
}

function paintGlyphs(
  ctx: CanvasRenderingContext2D,
  glyphs: readonly Glyph[],
  view: { panX: number; panY: number; scaleX: number; scaleY: number },
  selected: string | null,
  width: number,
  height: number,
) {
  for (const glyph of glyphs) {
    const box = glyphBox(glyph, view);
    if (box.x > width || box.x + box.w < 0 || box.y > height || box.y + box.h < 0) continue;
    ctx.strokeStyle = glyph.id === selected ? SELECTED : ALT;
    ctx.lineWidth = glyph.kind === "tip" ? 3 : 1.5;
    ctx.strokeRect(box.x, box.y, box.w, box.h);
  }
}
