import type { LinkNode } from "./link";
import { backboneColumns } from "./link";

export interface LinkEdge {
  from: string;
  to: string;
}

export interface Bubble {
  id: string;
  kind: "bubble" | "tip";
  start: number;
  end: number;
  members: string[];
  touches: string[];
  parent: string | null;
}

export interface Glyph {
  id: string;
  kind: "bubble" | "tip";
  start: number;
  end: number;
  depth: number;
}

export interface Scene {
  nodeIds: string[];
  glyphs: Glyph[];
}

/** Alt segments that share edges form one bubble. The reference span comes only from the backbone segments they touch. */
export function findBubbles(nodes: readonly LinkNode[], edges: readonly LinkEdge[]): Bubble[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const backbone = new Set(nodes.filter((node) => node.backbone).map((node) => node.id));
  const adj = new Map<string, string[]>();
  for (const edge of edges) {
    push(adj, edge.from, edge.to);
    push(adj, edge.to, edge.from);
  }
  const seen = new Set<string>();
  const found: Bubble[] = [];
  for (const node of nodes) {
    if (node.backbone || seen.has(node.id)) continue;
    const members: string[] = [];
    const stack = [node.id];
    while (stack.length) {
      const current = stack.pop()!;
      if (seen.has(current) || backbone.has(current)) continue;
      seen.add(current);
      members.push(current);
      for (const next of adj.get(current) ?? []) stack.push(next);
    }
    members.sort();
    const touches = new Set<string>();
    for (const member of members) {
      for (const next of adj.get(member) ?? []) {
        if (backbone.has(next)) touches.add(next);
      }
    }
    const ordered = [...touches].sort((a, b) => (byId.get(a)?.so ?? 0) - (byId.get(b)?.so ?? 0));
    const first = byId.get(ordered[0] ?? "");
    const last = byId.get(ordered[ordered.length - 1] ?? "");
    const start = first?.so ?? 0;
    const end = last && last.so != null ? last.so + last.length : start;
    found.push({
      id: `b:${members.join(".")}`,
      kind: ordered.length >= 2 ? "bubble" : "tip",
      start,
      end,
      members,
      touches: ordered,
      parent: null,
    });
  }
  for (const bubble of found) {
    if (bubble.kind !== "bubble") continue;
    let parent: Bubble | null = null;
    for (const other of found) {
      if (other === bubble || other.kind !== "bubble") continue;
      const contains = other.start <= bubble.start && other.end >= bubble.end && (other.start < bubble.start || other.end > bubble.end);
      if (!contains) continue;
      if (!parent || other.end - other.start < parent.end - parent.start) parent = other;
    }
    bubble.parent = parent?.id ?? null;
  }
  found.sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id));
  return found;
}

export function sceneFor(
  level: "overview" | "chain" | "node" | "base",
  nodes: readonly LinkNode[],
  bubbles: readonly Bubble[],
  open: readonly string[],
): Scene {
  if (level === "node" || level === "base") {
    return { nodeIds: nodes.map((node) => node.id), glyphs: [] };
  }
  const nodeIds = new Set(nodes.filter((node) => node.backbone).map((node) => node.id));
  const glyphs: Glyph[] = [];
  const opened = new Set(open);
  for (const bubble of bubbles) {
    if (bubble.parent == null) reveal(bubble, bubbles, opened, glyphs, nodeIds, 1);
  }
  return { nodeIds: [...nodeIds], glyphs: spreadGlyphs(glyphs) };
}

export const LEVEL_ORDER = ["overview", "chain", "node", "base"] as const;

export interface Crumb {
  id: string;
  kind: "region" | "level" | "bubble";
  level?: (typeof LEVEL_ORDER)[number];
  bubbleId?: string;
}

/** Outer-to-inner opened bubbles. Overview and node/base trails omit them. */
export function openedNest(bubbles: readonly Bubble[], open: readonly string[]): Bubble[] {
  const byId = new Map(bubbles.map((bubble) => [bubble.id, bubble]));
  return open
    .map((id) => byId.get(id))
    .filter((bubble): bubble is Bubble => Boolean(bubble))
    .sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start || a.id.localeCompare(b.id));
}

export function nestUpTo(bubbles: readonly Bubble[], id: string): string[] {
  const byId = new Map(bubbles.map((bubble) => [bubble.id, bubble]));
  const path: string[] = [];
  let current = byId.get(id) ?? null;
  while (current) {
    path.push(current.id);
    current = current.parent ? byId.get(current.parent) ?? null : null;
  }
  return path.reverse();
}

export function crumbTrail(
  level: (typeof LEVEL_ORDER)[number],
  bubbles: readonly Bubble[],
  open: readonly string[],
): Crumb[] {
  const crumbs: Crumb[] = [{ id: "region", kind: "region" }];
  for (const item of LEVEL_ORDER) {
    crumbs.push({ id: `level:${item}`, kind: "level", level: item });
    if (item === level) break;
  }
  if (level === "chain") {
    for (const bubble of openedNest(bubbles, open)) {
      crumbs.push({ id: bubble.id, kind: "bubble", bubbleId: bubble.id });
    }
  }
  return crumbs;
}

export function columnsForBubble(nodes: readonly LinkNode[], bubble: Bubble): number[] {
  const columns = backboneColumns(nodes);
  return bubble.touches.map((id) => columns.findIndex((node) => node.id === id)).filter((index) => index >= 0);
}

function reveal(
  bubble: Bubble,
  bubbles: readonly Bubble[],
  open: Set<string>,
  glyphs: Glyph[],
  nodeIds: Set<string>,
  depth: number,
) {
  const children = bubbles.filter((item) => item.parent === bubble.id);
  if (!open.has(bubble.id)) {
    glyphs.push({ id: bubble.id, kind: bubble.kind, start: bubble.start, end: bubble.end, depth });
    return;
  }
  if (children.length === 0) {
    for (const id of bubble.members) nodeIds.add(id);
    return;
  }
  const nested = new Set(children.flatMap((child) => child.members));
  for (const id of bubble.members) {
    if (!nested.has(id)) nodeIds.add(id);
  }
  for (const child of children) reveal(child, bubbles, open, glyphs, nodeIds, depth + 1);
}

function spreadGlyphs(glyphs: readonly Glyph[]): Glyph[] {
  const ordered = [...glyphs].sort((a, b) => a.depth - b.depth || b.id.length - a.id.length);
  const placed: Glyph[] = [];
  for (const glyph of ordered) {
    let depth = glyph.depth;
    while (placed.some((other) => other.depth === depth && other.start < glyph.end && glyph.start < other.end)) depth += 1;
    placed.push({ ...glyph, depth });
  }
  return placed;
}

function push(adj: Map<string, string[]>, from: string, to: string) {
  const list = adj.get(from);
  if (list) list.push(to);
  else adj.set(from, [to]);
}
