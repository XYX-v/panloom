export const ZOOM_MS = 250;

export type View = { panX: number; panY: number; scaleX: number; scaleY: number };

/** CSS cubic-bezier(0, 0, 0.25, 1) — Auspice leaflet-zoom-anim. */
export function easeZoom(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let x = t;
  for (let i = 0; i < 8; i += 1) {
    const cx = 0;
    const bx = 3 * 0.25;
    const ax = 1 - cx - bx;
    const current = ((ax * x + bx) * x + cx) * x;
    const dx = (3 * ax * x + 2 * bx) * x + cx;
    if (Math.abs(dx) < 1e-6) break;
    x -= (current - t) / dx;
  }
  x = Math.min(1, Math.max(0, x));
  const cy = 0;
  const by = 3 * 1;
  const ay = 1 - cy - by;
  return ((ay * x + by) * x + cy) * x;
}

export function lerpView(from: View, to: View, t: number): View {
  return {
    panX: from.panX + (to.panX - from.panX) * t,
    panY: from.panY + (to.panY - from.panY) * t,
    scaleX: from.scaleX + (to.scaleX - from.scaleX) * t,
    scaleY: from.scaleY + (to.scaleY - from.scaleY) * t,
  };
}

export function motionOff(): boolean {
  if (typeof document === "undefined") return false;
  if (document.documentElement.dataset.motion === "off") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Vertical pad so lanes fill the graph-stage (MiniMap is a sibling row, not in `height`). */
const FIT_PAD_TOP = 16;
const FIT_PAD_BOTTOM = 28;

export function fitView(
  start: number,
  end: number,
  maxY: number,
  width: number,
  height: number,
): View {
  const span = Math.max(end - start, 1);
  const scaleX = Math.max((width - 48) / span, 1e-9);
  const lanes = Math.max(maxY + 1, 1);
  const inner = Math.max(Math.max(height, 1) - FIT_PAD_TOP - FIT_PAD_BOTTOM, 24);
  const scaleY = Math.max(8, inner / (lanes + 0.2));
  return {
    scaleX,
    scaleY,
    panX: 24 - start * scaleX,
    panY: FIT_PAD_TOP,
  };
}
