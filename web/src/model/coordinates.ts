import type { LinkNode } from "./link";
import { backboneColumns } from "./link";

export function windowHalfOpen(start: number, end: number): { start0: number; end0: number } {
  if (start < 1 || end < start) throw new Error(`bad window ${start}-${end}`);
  return { start0: start - 1, end0: end };
}

export function locate(nodes: readonly LinkNode[], pos: number): { id: string; offset: number } | null {
  const so = pos - 1;
  for (const node of backboneColumns(nodes)) {
    const origin = node.so ?? 0;
    if (origin <= so && so < origin + node.length) return { id: node.id, offset: so - origin };
  }
  return null;
}

export function position(nodes: readonly LinkNode[], id: string, offset: number): number | null {
  const node = nodes.find((item) => item.id === id);
  if (!node?.backbone || node.so == null) return null;
  if (offset < 0 || offset >= node.length) throw new Error(`offset ${offset} is outside ${id}`);
  return node.so + offset + 1;
}
