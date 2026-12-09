/** Layout a GBZ window that has node id/length/preview but no x/y/so. */

export interface LayoutNode {
  id: string;
  length: number;
  occupancy?: number;
  preview?: string;
}

export interface LayoutEdge {
  from: string;
  to: string;
}

export interface LayoutPath {
  name: string;
  nodes: readonly string[];
}

export interface PlacedNode extends LayoutNode {
  x: number;
  y: number;
  so: number | null;
  sr: number | null;
  backbone: boolean;
}

export function pickBackbonePath<T extends LayoutPath>(paths: readonly T[], prefer?: string | null): T | null {
  const withNodes = paths.filter((path) => path.nodes.length);
  if (!withNodes.length) return null;
  const needles = prefer === "CHM13" ? (["CHM13", "GRCh38"] as const) : (["GRCh38", "CHM13"] as const);
  for (const needle of needles) {
    const hits = withNodes.filter((path) => path.name.includes(needle));
    if (hits.length) {
      return hits.reduce((best, path) => (path.nodes.length > best.nodes.length ? path : best));
    }
  }
  return withNodes.reduce((best, path) => (path.nodes.length > best.nodes.length ? path : best));
}

/**
 * Reference-anchored layout. Backbone x is cumulative length along the
 * chosen path (GRCh38, else CHM13, else longest). Other nodes take the mean
 * x of already placed neighbours; y is graph hop distance from the backbone.
 * Same idea as pipeline/extract_window.py, without rGFA SO.
 * Off-backbone so equals placed x (mean of placed neighbours). That
 * interpolated so is not an rGFA SO tag. backbone stays false.
 */
export function layoutGbz(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[],
  paths: readonly LayoutPath[],
  origin = 0,
  prefer?: string | null,
): PlacedNode[] {
  const backbonePath = pickBackbonePath(paths, prefer);
  const backboneOrder = backbonePath?.nodes ?? [];
  const backbone = new Set(backboneOrder);
  const adj = new Map<string, string[]>();
  for (const node of nodes) adj.set(node.id, []);
  for (const edge of edges) {
    adj.get(edge.from)?.push(edge.to);
    adj.get(edge.to)?.push(edge.from);
  }

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const placed = new Map<string, { x: number; y: number }>();
  let cursor = origin;
  const seenBackbone = new Set<string>();
  for (const id of backboneOrder) {
    if (seenBackbone.has(id)) continue;
    const node = byId.get(id);
    if (!node) continue;
    placed.set(id, { x: cursor, y: 0 });
    cursor += node.length;
    seenBackbone.add(id);
  }

  const depth = new Map<string, number>();
  const frontier: string[] = [];
  for (const id of backbone) {
    depth.set(id, 0);
    frontier.push(id);
  }
  let head = 0;
  while (head < frontier.length) {
    const current = frontier[head++];
    if (current == null) continue;
    for (const nxt of adj.get(current) ?? []) {
      if (depth.has(nxt)) continue;
      depth.set(nxt, (depth.get(current) ?? 0) + 1);
      frontier.push(nxt);
    }
  }

  if (!placed.size && nodes[0]) {
    placed.set(nodes[0].id, { x: origin, y: 0 });
    if (!depth.has(nodes[0].id)) depth.set(nodes[0].id, 0);
  }

  for (let pass = 0; pass < 8; pass += 1) {
    for (const node of nodes) {
      if (backbone.has(node.id) && placed.has(node.id)) continue;
      const neighbors = (adj.get(node.id) ?? []).map((id) => placed.get(id)?.x).filter((x): x is number => x != null);
      if (!neighbors.length) continue;
      placed.set(node.id, {
        x: neighbors.reduce((sum, x) => sum + x, 0) / neighbors.length,
        y: depth.get(node.id) ?? 1,
      });
    }
  }

  return nodes.map((node) => {
    const onBackbone = backbone.has(node.id);
    const point = placed.get(node.id) ?? { x: origin, y: depth.get(node.id) ?? 1 };
    return {
      ...node,
      x: point.x,
      y: point.y,
      so: point.x,
      sr: null,
      backbone: onBackbone,
    };
  });
}
