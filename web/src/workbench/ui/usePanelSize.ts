import { useCallback, useState } from "react";

export const PANEL_SIZE_KEY = "panloom.bench.sizes";

export function clampPanelSize(value: number, min: number, max: number): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  if (Number.isNaN(value) || value === Number.NEGATIVE_INFINITY) return lo;
  if (value === Number.POSITIVE_INFINITY) return hi;
  return Math.min(hi, Math.max(lo, value));
}

function getStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readSizes(): Record<string, number> {
  const storage = getStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(PANEL_SIZE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeSizes(sizes: Record<string, number>): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(PANEL_SIZE_KEY, JSON.stringify(sizes));
  } catch {
    /* private mode */
  }
}

export function readPanelSize(key: string, defaultSize: number, min: number, max: number): number {
  return clampPanelSize(readSizes()[key] ?? defaultSize, min, max);
}

export function usePanelSize(
  key: string,
  defaultSize: number,
  min: number,
  max: number,
): [number, (next: number) => void] {
  const [size, setSizeState] = useState(() => readPanelSize(key, defaultSize, min, max));

  const setSize = useCallback(
    (next: number) => {
      const clamped = clampPanelSize(next, min, max);
      setSizeState(clamped);
      const sizes = readSizes();
      sizes[key] = clamped;
      writeSizes(sizes);
    },
    [key, min, max],
  );

  return [size, setSize];
}
