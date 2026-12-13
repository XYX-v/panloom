export const MINIMAP_PAD = 4;
export const MIN_SCALE = 1e-9;
export const MAX_SCALE = 40;

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_SCALE;
  return Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
}

/** Keep a window inside [lo, hi] without shrinking below 1 bp. */
export function clampRange(start: number, end: number, lo: number, hi: number): { start: number; end: number } {
  const regionLo = Number.isFinite(lo) ? lo : 0;
  const regionHi = Number.isFinite(hi) ? hi : regionLo + 1;
  const regionSpan = Math.max(regionHi - regionLo, 1);
  const rawStart = Number.isFinite(start) ? start : regionLo;
  const rawEnd = Number.isFinite(end) ? end : regionHi;
  const span = Math.min(Math.max(rawEnd - rawStart, 1), regionSpan);
  let nextStart = rawStart;
  if (nextStart < regionLo) nextStart = regionLo;
  if (nextStart + span > regionHi) nextStart = regionHi - span;
  return { start: nextStart, end: nextStart + span };
}

export function xFromBp(bp: number, regionStart: number, regionEnd: number, width: number, pad = MINIMAP_PAD): number {
  const span = Math.max(regionEnd - regionStart, 1);
  const inner = Math.max(width - pad * 2, 1);
  return ((bp - regionStart) / span) * inner + pad;
}

export function bpFromX(x: number, regionStart: number, regionEnd: number, width: number, pad = MINIMAP_PAD): number {
  const span = Math.max(regionEnd - regionStart, 1);
  const inner = Math.max(width - pad * 2, 1);
  const t = Math.max(0, Math.min(1, (x - pad) / inner));
  return regionStart + t * span;
}

export function viewportFromView(panX: number, scaleX: number, canvasWidth: number): { start: number; end: number } {
  const scale = clampScale(scaleX);
  return {
    start: (0 - panX) / scale,
    end: (canvasWidth - panX) / scale,
  };
}

export function panXToCenter(bp: number, scaleX: number, canvasWidth: number): number {
  return canvasWidth / 2 - bp * clampScale(scaleX);
}

export function viewportRect(
  viewStart: number,
  viewEnd: number,
  regionStart: number,
  regionEnd: number,
  width: number,
  height: number,
  pad = MINIMAP_PAD,
): { x: number; y: number; w: number; h: number } {
  const clamped = clampRange(viewStart, viewEnd, regionStart, regionEnd);
  const x1 = xFromBp(clamped.start, regionStart, regionEnd, width, pad);
  const x2 = xFromBp(clamped.end, regionStart, regionEnd, width, pad);
  const x = Math.min(x1, x2);
  const w = Math.max(8, Math.abs(x2 - x1));
  return { x, y: 2, w, h: Math.max(height - 4, 8) };
}

export function pointInRect(
  x: number,
  y: number,
  rect: { x: number; y: number; w: number; h: number },
  slop = 0,
): boolean {
  return x >= rect.x - slop && x <= rect.x + rect.w + slop && y >= rect.y - slop && y <= rect.y + rect.h + slop;
}

/** Place a floating tip so it does not cover `box`. */
export function placeTip(
  box: { x: number; y: number; w: number; h: number },
  tipW: number,
  tipH: number,
  viewW: number,
  viewH: number,
  pad = 8,
): { left: number; top: number } {
  const width = Math.max(tipW, 1);
  const height = Math.max(tipH, 1);
  let left = box.x + box.w + pad;
  let top = box.y;
  if (left + width > viewW - pad) left = box.x - width - pad;
  if (left < pad) left = pad;
  if (left + width > viewW - pad) left = Math.max(pad, viewW - width - pad);
  if (top + height > viewH - pad) top = box.y - height - pad;
  if (top < pad) top = pad;
  if (top + height > viewH - pad) top = Math.max(pad, viewH - height - pad);
  const overlaps = left < box.x + box.w && left + width > box.x && top < box.y + box.h && top + height > box.y;
  if (overlaps) {
    const below = box.y + box.h + pad;
    if (below + height <= viewH - pad) top = below;
    else top = Math.max(pad, box.y - height - pad);
  }
  return { left, top };
}
