import { useEffect, useState } from "react";
import { publicUrl } from "../model/asset";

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
  path_count: number;
  nodes: ViewNode[];
  edges: { from: string; to: string }[];
  backbone: string[];
  node_classes?: { core: number; shell: number; cloud: number; unassigned?: number };
  paths?: { name: string; accession: string }[];
}

export function useRegionGraph(regionId: string | null) {
  const [graph, setGraph] = useState<ViewGraph | null>(null);
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "missing">("idle");

  useEffect(() => {
    if (!regionId) {
      setGraph(null);
      setPhase("idle");
      return;
    }
    let live = true;
    setPhase("loading");
    fetch(publicUrl(`/regions/${regionId}.json`))
      .then((response) => {
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(String(response.status));
        return response.json() as Promise<ViewGraph>;
      })
      .then((data) => {
        if (!live) return;
        setGraph(data);
        setPhase(data ? "ready" : "missing");
      })
      .catch(() => {
        if (!live) return;
        setGraph(null);
        setPhase("missing");
      });
    return () => {
      live = false;
    };
  }, [regionId]);

  return { graph, phase };
}
