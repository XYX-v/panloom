import { useMemo, useRef, useState } from "react";
import { GraphCanvas } from "../charts/GraphCanvas";
import type { GraphHandle, ViewGraph } from "../charts/GraphCanvas";
import { TASKS } from "../content/copy";
import { useJson } from "../data/useJson";
import { count } from "../data/format";
import { AppLink } from "./AppLink";
import { Explorer, Field, Pills } from "./Explorer";
import { PATHS } from "./paths";
import { graphAsset, REGIONS } from "./prefs";
import type { RegionId } from "./prefs";
import { useTrial } from "./trial";

type ColorMode = "backbone" | "length" | "occupancy" | "gene" | "reconcile" | "blind" | "confidence";
type ZoomLevel = "overview" | "chain" | "node";

interface GenesFile {
  genes?: { symbol: string; backbone?: string[]; start?: number; end?: number }[];
  note?: string;
}

interface ReconcileFile {
  records?: { category: string; pos?: number }[];
  reason?: string;
  totals?: Record<string, number>;
  status?: string;
}

interface M1File {
  nodes?: Record<string, number>;
  role?: string;
}

interface M2File {
  bubble_ids?: string[];
  bubble_confidence?: number[][];
  confidence_note?: string;
}

const COLORS: { key: ColorMode; zh: string; en: string }[] = [
  { key: "backbone", zh: "主干", en: "Backbone" },
  { key: "length", zh: "长度", en: "Length" },
  { key: "occupancy", zh: "占用", en: "Occupancy" },
  { key: "gene", zh: "基因", en: "Gene" },
  { key: "reconcile", zh: "对账", en: "Reconcile" },
  { key: "blind", zh: "盲区", en: "Blind" },
  { key: "confidence", zh: "补全置信", en: "Impute conf." },
];

const GENE_PALETTE = ["#1d3f66", "#3e6d8a", "#e5a50a", "#b13507", "#5c6573", "#6b8f71", "#8a5a3e"];
const RECONCILE_COLOR: Record<string, string> = {
  match: "#1d3f66",
  graph_only: "#e5a50a",
  linear_only: "#b13507",
  allele_mismatch: "#b13507",
  incomparable: "#5c6573",
};

export function TaskA() {
  const { t, lang, region, setRegion, markDone, done } = useTrial();
  const copy = TASKS.graph;
  const graphRef = useRef<GraphHandle>(null);
  const [color, setColor] = useState<ColorMode>("backbone");
  const [zoom, setZoom] = useState<ZoomLevel>("overview");
  const [selected, setSelected] = useState<string | null>(null);

  const graphFile = graphAsset(region, "sv");
  const graph = useJson<ViewGraph>(graphFile);
  const genes = useJson<GenesFile>(color === "gene" && region !== "ecoli" ? `regions/${region}.genes.json` : "", true);
  const reconcile = useJson<ReconcileFile>(color === "reconcile" ? `regions/${region}.reconcile.json` : "", true);
  const m1 = useJson<M1File>(color === "blind" ? `regions/${region}.m1.json` : "", true);
  const m2 = useJson<M2File>(color === "confidence" ? `regions/${region}.m2.json` : "", true);
  const ecoliGenes = useJson<{ examples?: { name: string; nodes?: string[] }[] }>(
    color === "gene" && region === "ecoli" ? "regions/ecoli.json" : "",
    true,
  );

  const hasOccupancy = Boolean(graph.data?.nodes.some((node) => node.occupancy != null));
  const hasGenes = true;
  const hasReconcile = true;
  const hasBlind = region === "ecoli";
  const hasConf = region !== "ecoli";

  const disableReason: Partial<Record<ColorMode, string>> = {
    occupancy: hasOccupancy
      ? undefined
      : lang === "zh"
        ? "占用只写在大肠杆菌构图节点上"
        : "Occupancy exists only on E. coli construction nodes",
    gene: hasGenes ? undefined : lang === "zh" ? "这个窗口没有 genes.json" : "No genes.json for this window",
    reconcile: hasReconcile ? undefined : lang === "zh" ? "没有对账记录" : "No reconcile records",
    blind: hasBlind ? undefined : lang === "zh" ? "没有位点级盲区分数（人类 M1 不按节点着色）" : "No per-node blind-spot scores",
    confidence: hasConf ? undefined : lang === "zh" ? "没有 bubble_confidence" : "No bubble_confidence",
  };

  const tints = useMemo(() => {
    const g = graph.data;
    if (!g) return null;
    if (color === "gene") {
      const map: Record<string, string> = {};
      if (genes.data?.genes?.length) {
        genes.data.genes.forEach((gene, index) => {
          const fill = GENE_PALETTE[index % GENE_PALETTE.length] ?? "#1d3f66";
          for (const id of gene.backbone ?? []) map[id] = fill;
        });
      }
      if (region === "ecoli" && ecoliGenes.data?.examples?.length) {
        ecoliGenes.data.examples.forEach((gene, index) => {
          const fill = GENE_PALETTE[index % GENE_PALETTE.length] ?? "#1d3f66";
          for (const id of gene.nodes ?? []) map[id] = fill;
        });
      }
      return Object.keys(map).length ? map : null;
    }
    if (color === "reconcile" && reconcile.data?.records?.length) {
      const map: Record<string, string> = {};
      for (const rec of reconcile.data.records) {
        const pos = rec.pos;
        if (pos == null) continue;
        const node = g.nodes.find((item) => item.so != null && pos >= item.so && pos < item.so + item.length);
        if (node) map[node.id] = RECONCILE_COLOR[rec.category] ?? "#5c6573";
      }
      return map;
    }
    if (color === "confidence" && m2.data?.bubble_ids && m2.data.bubble_confidence?.[0]) {
      const map: Record<string, string> = {};
      const row = m2.data.bubble_confidence[0];
      m2.data.bubble_ids.forEach((bid, i) => {
        const conf = row[i] ?? 0;
        const members = bid.replace(/^b:/, "").split(".");
        const tval = Math.max(0, Math.min(1, conf));
        const fill = `rgb(${Math.round(177 + (29 - 177) * tval)}, ${Math.round(53 + (63 - 53) * tval)}, ${Math.round(7 + (102 - 7) * tval)})`;
        for (const id of members) map[id] = fill;
      });
      return map;
    }
    return null;
  }, [color, graph.data, genes.data, reconcile.data, m2.data, ecoliGenes.data, region]);

  const risk = color === "blind" ? (m1.data?.nodes ?? null) : null;

  const node = selected ? graph.data?.nodes.find((item) => item.id === selected) : undefined;
  const neighbours = useMemo(() => {
    if (!graph.data || !selected) return { ins: [] as string[], outs: [] as string[] };
    return {
      ins: graph.data.edges.filter((edge) => edge.to === selected).map((edge) => edge.from),
      outs: graph.data.edges.filter((edge) => edge.from === selected).map((edge) => edge.to),
    };
  }, [graph.data, selected]);

  const highlight = useMemo(() => {
    if (!selected || !graph.data) return null;
    const forward = new Set<string>([selected]);
    const backward = new Set<string>([selected]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of graph.data.edges) {
        if (forward.has(edge.from) && !forward.has(edge.to)) {
          forward.add(edge.to);
          changed = true;
        }
        if (backward.has(edge.to) && !backward.has(edge.from)) {
          backward.add(edge.from);
          changed = true;
        }
      }
    }
    return new Set([...forward, ...backward]);
  }, [selected, graph.data]);

  const viewWindow = useMemo(() => {
    const g = graph.data;
    if (!g) return null;
    if (zoom === "overview" || !node) return { start: g.start, end: g.end };
    const origin = node.so ?? node.x;
    const pad = zoom === "node" ? Math.max(node.length * 4, g.region_id === "ecoli" ? 8000 : 4000) : g.region_id === "ecoli" ? 120000 : 40000;
    return {
      start: Math.max(g.start, Math.floor(origin - pad)),
      end: Math.min(g.end, Math.ceil(origin + node.length + pad)),
    };
  }, [graph.data, zoom, node]);

  const activeColor = disableReason[color] ? "backbone" : color;

  const result = graph.data
    ? selected && node
      ? t(copy.result)
          .replace("{nodes}", count(graph.data.node_count))
          .replace("{edges}", count(graph.data.edge_count))
          .replace("{id}", node.id)
          .replace("{length}", count(node.length))
          .replace("{ins}", count(neighbours.ins.length))
          .replace("{outs}", count(neighbours.outs.length))
      : t(copy.idle)
    : t(copy.idle);

  function onSelect(id: string | null) {
    setSelected(id);
    if (id) markDone("graph");
  }

  const source = graphFile;
  const gene = node && genes.data?.genes?.find((item) => item.backbone?.includes(node.id));

  return (
    <Explorer
      id={copy.id}
      page
      title={t(copy.title)}
      lead={t(copy.lead)}
      controls={
        <>
          <Field label={lang === "zh" ? "区段" : "Region"}>
            <select
              value={region}
              onChange={(event) => {
                setRegion(event.target.value as RegionId);
                setSelected(null);
                setZoom("overview");
              }}
            >
              {REGIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {lang === "zh" ? item.zh : item.en}
                </option>
              ))}
            </select>
          </Field>
          <Pills
            legend={lang === "zh" ? "着色" : "Colour"}
            value={activeColor}
            onChange={setColor}
            options={COLORS.map((item) => ({
              key: item.key,
              label: lang === "zh" ? item.zh : item.en,
              disabled: Boolean(disableReason[item.key]),
              title: disableReason[item.key],
            }))}
          />
          {disableReason[color] ? <p className="hint">{disableReason[color]}</p> : null}
          <Pills
            legend={lang === "zh" ? "缩放" : "Zoom"}
            value={zoom}
            onChange={setZoom}
            options={[
              { key: "overview", label: lang === "zh" ? "总览" : "Overview" },
              { key: "chain", label: lang === "zh" ? "链" : "Chain", disabled: !selected, title: selected ? undefined : lang === "zh" ? "先点一个节点" : "Select a node first" },
              { key: "node", label: lang === "zh" ? "节点" : "Node", disabled: !selected, title: selected ? undefined : lang === "zh" ? "先点一个节点" : "Select a node first" },
            ]}
          />
          {region === "ecoli" && hasOccupancy ? (
            <p className="legend-row">
              <span>
                <i className="swatch" style={{ background: "#5c6573" }} />0
              </span>
              <span>
                <i className="swatch" style={{ background: "#e5a50a" }} />1
              </span>
              <span>
                <i className="swatch" style={{ background: "#3e6d8a" }} />2–4
              </span>
              <span>
                <i className="swatch" style={{ background: "#1d3f66" }} />≥5
              </span>
              <span>{lang === "zh" ? "构图占用循环" : "construction occupancy"}</span>
            </p>
          ) : null}
        </>
      }
      caption={
        <span className="mono">
          {source}
          {graph.data
            ? ` · ${graph.data.reference} · ${graph.data.node_count} nodes / ${graph.data.edge_count} edges`
            : ""}
          {node
            ? ` · ${node.id} ${node.length} bp${node.occupancy != null ? ` occ=${node.occupancy}` : ""}${gene ? ` ${gene.symbol}` : ""} in ${neighbours.ins.length} / out ${neighbours.outs.length}`
            : ""}
        </span>
      }
      downloads={
        <>
          <button type="button" className="btn btn--quiet" onClick={() => graphRef.current?.exportPng()}>
            PNG
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => graphRef.current?.exportSvg()}>
            SVG
          </button>
        </>
      }
      result={graph.error ? graph.error : result}
      next={
        done.graph ? (
          <AppLink className="next" to={PATHS.impute}>
            {t(copy.next)} →
          </AppLink>
        ) : null
      }
    >
      {graph.data ? (
        <GraphCanvas
          ref={graphRef}
          graph={graph.data}
          selected={selected}
          onSelect={onSelect}
          tints={tints}
          risk={risk}
          highlight={highlight}
          viewWindow={viewWindow}
          colorMode={activeColor}
        />
      ) : (
        <div className="plate plate--empty mono">{graph.error ?? `loading ${graphFile} …`}</div>
      )}
    </Explorer>
  );
}
