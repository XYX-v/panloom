export interface LinkNode {
  id: string;
  length: number;
  so: number | null;
  backbone: boolean;
}

export interface NodeLink {
  id: string;
  length: number;
  so: number | null;
  backbone: boolean;
  matrixColumn: number | null;
  trackStart: number | null;
  trackEnd: number | null;
}

/** Reference segments in path order. Other segments are not columns and not track intervals. */
export function backboneColumns(nodes: readonly LinkNode[]): LinkNode[] {
  return nodes
    .filter((node) => node.backbone && node.so != null)
    .slice()
    .sort((a, b) => (a.so ?? 0) - (b.so ?? 0) || a.id.localeCompare(b.id));
}

export function linkNode(nodes: readonly LinkNode[], id: string): NodeLink | null {
  const node = nodes.find((item) => item.id === id);
  if (!node) return null;
  if (!node.backbone || node.so == null) {
    return {
      id: node.id,
      length: node.length,
      so: node.so,
      backbone: false,
      matrixColumn: null,
      trackStart: null,
      trackEnd: null,
    };
  }
  const column = backboneColumns(nodes).findIndex((item) => item.id === node.id);
  return {
    id: node.id,
    length: node.length,
    so: node.so,
    backbone: true,
    matrixColumn: column,
    trackStart: node.so,
    trackEnd: node.so + node.length,
  };
}
