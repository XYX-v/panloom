import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { ViewGraph, ViewNode } from "../charts/GraphCanvas";
import type { GeneBlock } from "../charts/GeneTrack";
import { bpFromX, pointInRect, viewportFromView, viewportRect, xFromBp } from "../charts/minimapMath";
import type { View } from "../charts/viewMotion";

export interface MiniMapHandle {
  redraw: (view: View, canvasWidth: number) => void;
}

function token(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function originOf(node: ViewNode): number {
  return node.backbone && node.so != null ? node.so : node.x;
}

export const MiniMap = forwardRef<
  MiniMapHandle,
  {
    graph: ViewGraph;
    genes?: readonly GeneBlock[];
    lang?: "zh" | "en";
    onCenter: (bp: number) => void;
    onPanDelta: (deltaBp: number) => void;
  }
>(function MiniMap({ graph, genes = [], lang = "zh", onCenter, onPanDelta }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const graphRef = useRef(graph);
  const genesRef = useRef(genes);
  const viewRef = useRef<View>({ panX: 24, panY: 20, scaleX: 1, scaleY: 16 });
  const canvasWRef = useRef(1);
  const onCenterRef = useRef(onCenter);
  const onPanRef = useRef(onPanDelta);
  graphRef.current = graph;
  genesRef.current = genes;
  onCenterRef.current = onCenter;
  onPanRef.current = onPanDelta;

  function paint(view: View, cssWidth: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    viewRef.current = view;
    const width = Math.max(cssWidth, canvas.clientWidth || 1);
    canvasWRef.current = width;
    const height = Math.max(canvas.clientHeight || 32, 28);
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(width * ratio));
    canvas.height = Math.max(1, Math.floor(height * ratio));
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const bg = token("--panel-2", "#f3f5f8");
    const navy = token("--navy", "#1d3f66");
    const link = token("--link", "#3e6d8a");
    const gold = token("--gold", "#c47b16");
    const line = token("--line", token("--rule", "#d0d0d0"));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = line;
    ctx.beginPath();
    ctx.moveTo(0, height - 0.5);
    ctx.lineTo(width, height - 0.5);
    ctx.stroke();
    const current = graphRef.current;
    const span = Math.max(current.end - current.start, 1);
    const xOf = (bp: number) => xFromBp(bp, current.start, current.end, width);
    const dense = current.nodes.length > 4000;
    const stride = dense ? Math.ceil(current.nodes.length / 2400) : 1;
    for (let i = 0; i < current.nodes.length; i += stride) {
      const node = current.nodes[i];
      if (!node) continue;
      const x = xOf(originOf(node));
      const w = Math.max((node.length / span) * (width - 8), 1);
      ctx.fillStyle = node.backbone ? navy : link;
      ctx.fillRect(x, node.backbone ? 14 : 8, w, node.backbone ? 8 : 6);
    }
    ctx.globalAlpha = 0.85;
    for (const gene of genesRef.current) {
      const a = gene.start ?? current.start;
      const b = gene.end ?? a + 1;
      const x = xOf(Math.max(a, current.start));
      const w = Math.max(xOf(Math.min(b, current.end)) - x, 2);
      ctx.fillStyle = gold;
      ctx.fillRect(x, 4, w, 4);
    }
    ctx.globalAlpha = 1;
    const vis = viewportFromView(view.panX, view.scaleX, canvasWRef.current);
    const rect = viewportRect(vis.start, vis.end, current.start, current.end, width, height);
    ctx.fillStyle = "rgba(197, 123, 22, 0.16)";
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  }

  useImperativeHandle(ref, () => ({
    redraw(view, canvasWidth) {
      paint(view, canvasWidth);
    },
  }));

  useEffect(() => {
    paint(viewRef.current, canvasRef.current?.clientWidth || 1);
  }, [graph, genes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let drag: { lastBp: number } | null = null;
    let moved = false;
    const bpAt = (clientX: number) => {
      const bounds = canvas.getBoundingClientRect();
      return bpFromX(clientX - bounds.left, graphRef.current.start, graphRef.current.end, bounds.width);
    };
    const rectAt = () => {
      const bounds = canvas.getBoundingClientRect();
      const vis = viewportFromView(viewRef.current.panX, viewRef.current.scaleX, canvasWRef.current);
      return viewportRect(vis.start, vis.end, graphRef.current.start, graphRef.current.end, bounds.width, bounds.height);
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left;
      const y = event.clientY - bounds.top;
      const onRect = pointInRect(x, y, rectAt(), 6);
      moved = false;
      if (onRect) {
        drag = { lastBp: bpAt(event.clientX) };
        canvas.setPointerCapture(event.pointerId);
        canvas.dataset.dragging = "1";
      } else {
        drag = { lastBp: Number.NaN };
      }
    };
    const onMove = (event: PointerEvent) => {
      if (!drag || Number.isNaN(drag.lastBp)) return;
      const bp = bpAt(event.clientX);
      const delta = bp - drag.lastBp;
      if (Math.abs(delta) < 1e-9) return;
      moved = true;
      drag.lastBp = bp;
      onPanRef.current(delta);
    };
    const onUp = (event: PointerEvent) => {
      const wasDrag = drag;
      drag = null;
      canvas.dataset.dragging = "0";
      if (!wasDrag) return;
      if (!moved) onCenterRef.current(bpAt(event.clientX));
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  }, [graph.region_id]);

  return (
    <canvas
      ref={canvasRef}
      className="wb-minimap"
      data-surface="minimap"
      height={32}
      aria-label={lang === "zh" ? "区段总览，点击居中，拖动视窗平移" : "Region overview. Click to centre, drag the window to pan"}
    />
  );
});
