import { useCallback, useEffect, useMemo, useState } from "react";
import { publicUrl } from "../model/asset";
import type { Level } from "../model/logic";
import type { MessageKey } from "../model/messages";
import { crumbTrail, findBubbles, sceneFor } from "../model/zoom";
import { GraphCanvas } from "./GraphCanvas";
import type { ViewGraph, ViewNode } from "./regionGraph";
import { ReproduceList } from "./Reproduce";
import type { ReproduceFile, ReproduceItem } from "../model/reproduce";
import { RECONCILE_CATEGORIES, type ReconcileCategory, type ReconcileFile } from "../model/alleles";
import { CrumbNav, MiniMap, levelMessage } from "./Trail";
import { useUi } from "./useUi";

interface Strain {
  strain: string;
  accession: string;
  named_genes: number;
}

interface GeneRow {
  name: string;
  present: boolean[];
  class: "core" | "shell" | "cloud";
  nodes?: string[];
  by_strain?: string[][];
  status?: Array<"mapped" | "unmapped" | "absent">;
}

interface GraphCounts {
  minigraph: string;
  node_count: number;
  edge_count: number;
  path_count: number;
  node_classes: { core: number; shell: number; cloud: number; unassigned?: number };
}

interface EcoliView {
  strains: Strain[];
  core: number;
  shell: number;
  cloud: number;
  examples: GeneRow[];
  graph?: GraphCounts;
}

interface EcoliGrowth {
  n_strains: number;
  series: { k: number; core_mean: number; pan_mean: number }[];
}

interface EcoliFailure {
  strain: string;
  pos: number;
  error: string;
  kind: string;
  p: number;
  reason?: string;
}

interface M1InspectEvent {
  strain: string;
  pos: number;
  kind: string;
  p: number;
  ci?: [number, number] | null;
  bin_rate?: number | null;
  features?: { name: string; value: number; importance: number }[];
  in_repeat?: boolean;
  repeat_name?: string | null;
  explore?: boolean;
  alt_ids?: string[];
}

interface M1File {
  nodes: Record<string, number>;
  model: string;
  threshold: number;
  role?: string;
  events?: {
    events: M1InspectEvent[];
    by_node: Record<string, number>;
  };
}

interface EcoliReconcile extends ReconcileFile {
  totals?: Record<string, number>;
  linear_snv_total?: number;
}

interface CoverageCard {
  n_pos?: number;
  n_neg?: number;
  pooled?: {
    majority?: { auroc?: number };
    repeat?: { auroc?: number };
    gbdt?: { auroc?: number };
  };
  ecoli_coverage_train?: boolean;
}

interface MashCard {
  mash_non_core?: number;
  mlp_non_core?: number;
  majority_non_core?: number;
}

const catKey: Record<ReconcileCategory, MessageKey> = {
  match: "cat.match",
  graph_only: "cat.graph_only",
  linear_only: "cat.linear_only",
  allele_mismatch: "cat.allele_mismatch",
  incomparable: "cat.incomparable",
};

const zoomKey: Record<Level, MessageKey> = {
  overview: "zoom.overview",
  chain: "zoom.chain",
  node: "zoom.node",
  base: "zoom.base",
};

const WINDOW_BP = 250000;
const PAD_BP = 40000;
const FOCUS_BP = 20000;

export function EcoliFigure() {
  const { state, tr, dispatch } = useUi();
  const [data, setData] = useState<EcoliView | null>(null);
  const [reproduce, setReproduce] = useState<ReproduceItem[]>([]);
  const [reconcile, setReconcile] = useState<EcoliReconcile | null>(null);
  const [reconcileCat, setReconcileCat] = useState<ReconcileCategory | null>(null);
  const [m1, setM1] = useState<M1File | null>(null);
  const [m2, setM2] = useState<{ examples: { name: string; observed: number[]; predicted: number[] }[] } | null>(null);
  const [growth, setGrowth] = useState<EcoliGrowth | null>(null);
  const [failures, setFailures] = useState<EcoliFailure[]>([]);
  const [coverage, setCoverage] = useState<CoverageCard | null>(null);
  const [mash, setMash] = useState<MashCard | null>(null);
  const [graph, setGraph] = useState<ViewGraph | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStrain, setSelectedStrain] = useState<string | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const [windowRange, setWindowRange] = useState<{ start: number; end: number } | null>(null);
  const [visibleRange, setVisibleRange] = useState<{ start: number; end: number } | null>(null);
  const onView = useCallback((range: { start: number; end: number }) => {
    setVisibleRange((current) =>
      current && current.start === range.start && current.end === range.end ? current : range,
    );
  }, []);

  useEffect(() => {
    let live = true;
    fetch(publicUrl("/regions/ecoli.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: EcoliView | null) => {
        if (!live) return;
        setData(payload);
        const preferred = payload?.examples.find((item) => item.name === "stx2A") ?? payload?.examples[0];
        setSelected(preferred?.name ?? null);
      })
      .catch(() => {
        if (live) setData(null);
      });
    fetch(publicUrl("/regions/reproduce.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ReproduceFile | null) => {
        if (live) setReproduce(payload?.items ?? []);
      })
      .catch(() => {
        if (live) setReproduce([]);
      });
    fetch(publicUrl("/regions/ecoli.reconcile.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: EcoliReconcile | null) => {
        if (live) setReconcile(payload);
      })
      .catch(() => {
        if (live) setReconcile(null);
      });
    fetch(publicUrl("/regions/ecoli.m1.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (live) setM1(payload);
      })
      .catch(() => {
        if (live) setM1(null);
      });
    fetch(publicUrl("/regions/ecoli.m2.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (live) setM2(payload);
      })
      .catch(() => {
        if (live) setM2(null);
      });
    fetch(publicUrl("/ecoli_growth.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: EcoliGrowth | null) => {
        if (live) setGrowth(payload);
      })
      .catch(() => {
        if (live) setGrowth(null);
      });
    fetch(publicUrl("/m1_failures.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { examples?: EcoliFailure[] } | null) => {
        if (live) setFailures(payload?.examples ?? []);
      })
      .catch(() => {
        if (live) setFailures([]);
      });
    fetch(publicUrl("/ecoli_coverage.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: CoverageCard | null) => {
        if (live) setCoverage(payload);
      })
      .catch(() => {
        if (live) setCoverage(null);
      });
    fetch(publicUrl("/ecoli_mash.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: MashCard | null) => {
        if (live) setMash(payload);
      })
      .catch(() => {
        if (live) setMash(null);
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    let live = true;
    fetch(publicUrl("/regions/ecoli.graph.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ViewGraph | null) => {
        if (live) setGraph(payload);
      })
      .catch(() => {
        if (live) setGraph(null);
      });
    return () => {
      live = false;
    };
  }, []);

  const onSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    if (!id?.startsWith("b:") || state.level !== "chain") return;
    setOpen((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }, [state.level]);

  useEffect(() => setOpen([]), [state.level]);

  const gene = useMemo(
    () => data?.examples.find((item) => item.name === selected) ?? null,
    [data, selected],
  );
  const scene = useMemo(() => {
    if (!graph) return null;
    const bubbles = findBubbles(graph.nodes, graph.edges);
    const drawn = sceneFor(state.level, graph.nodes, bubbles, open);
    const ids = new Set(drawn.nodeIds);
    for (const id of gene?.nodes ?? []) ids.add(id);
    return {
      bubbles,
      glyphs: drawn.glyphs,
      graph: {
        ...graph,
        nodes: graph.nodes.filter((node) => ids.has(node.id)),
        edges: graph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)),
      },
    };
  }, [gene, graph, open, state.level]);
  const selectedNode = graph?.nodes.find((node) => node.id === selectedId) ?? null;
  const selectedBubble = scene?.bubbles.find((bubble) => bubble.id === selectedId) ?? null;
  const inspectEvent = lookupEvent(m1, selectedNode?.id, selectedBubble?.members);

  useEffect(() => {
    if (!graph) return;
    if (gene?.nodes?.length) {
      const around = locusWindow(graph, gene.nodes);
      if (around) {
        setWindowRange(around);
        return;
      }
    }
    setWindowRange({ start: graph.start, end: Math.min(graph.start + WINDOW_BP - 1, graph.end) });
  }, [gene, graph]);

  const highlight = useMemo(() => {
    if (!graph) return null;
    const geneNodes = gene?.nodes ?? [];
    const strainIndex = selectedStrain ? data?.strains.findIndex((item) => item.accession === selectedStrain) ?? -1 : -1;
    const strainBit = strainIndex >= 0 ? 1 << strainIndex : 0;
    if (geneNodes.length && strainIndex >= 0) {
      return new Set(geneNodes.filter((id) => {
        const node = graph.nodes.find((item) => item.id === id);
        return ((node?.mask ?? 0) & strainBit) !== 0;
      }));
    }
    if (geneNodes.length) return new Set(geneNodes);
    if (strainIndex >= 0) {
      return new Set(graph.nodes.filter((node) => ((node.mask ?? 0) & strainBit) !== 0).map((node) => node.id));
    }
    return null;
  }, [data, gene, graph, selectedStrain]);
  const total = data ? data.core + data.shell + data.cloud : 1;
  const graphClasses = data?.graph?.node_classes ?? graph?.node_classes;
  const graphTotal = graphClasses
    ? graphClasses.core + graphClasses.shell + graphClasses.cloud + (graphClasses.unassigned ?? 0)
    : 1;
  const examples = data?.examples ?? [];
  const fitted = windowRange ?? (graph ? { start: graph.start, end: Math.min(graph.start + WINDOW_BP - 1, graph.end) } : null);
  const view = visibleRange ?? fitted;
  const trail = crumbTrail(state.level, scene?.bubbles ?? [], open);
  const reconcileRows = reconcileCat ? (reconcile?.records ?? []).filter((row) => row.category === reconcileCat) : [];
  const shownReconcile = reconcileRows.slice(0, 40);
  const scaleStart = graph && view ? `${graph.reference}:${grouped(view.start)}` : null;
  const scaleEnd = view ? grouped(view.end) : null;

  return (
    <div className="sheet">
      <div className="lead">
        <div className="lead-copy">
          <p>
            <b>{tr("ecoliTitle")}</b>
            <span className="tag">{tr("extracted")}</span>
          </p>
          <CrumbNav
            symbol={tr("ecoliTitle")}
            crumbs={trail}
            bubbles={scene?.bubbles ?? []}
            label={tr("crumbNav")}
            levelLabel={(level) => tr(levelMessage(level))}
            bubbleLabel={(count) => tr("crumbBubble", { count })}
            tipLabel={(count) => tr("crumbTip", { count })}
            onCrumb={(crumb) => {
              if (crumb.kind === "region" || (crumb.kind === "level" && crumb.level === "overview")) {
                dispatch({ type: "setLevel", level: "overview" });
                setOpen([]);
                return;
              }
              if (crumb.kind === "level" && crumb.level) {
                dispatch({ type: "setLevel", level: crumb.level });
                if (crumb.level !== "chain") setOpen([]);
              }
            }}
          />
          <p className="quiet">{tr("ecoliWalkMethod")}</p>
          <p className="quiet">{tr("ecoliGeneCaveat")}</p>
          {data?.graph ? (
            <p>
              {tr("cutStats", {
                nodes: String(data.graph.node_count),
                edges: String(data.graph.edge_count),
                backbone: String(graph?.backbone_count ?? 0),
              })}
              <span> · minigraph {data.graph.minigraph}</span>
            </p>
          ) : null}
          {graphClasses ? (
            <p>
              {tr("ecoliNodeBar")}
              <span> · </span>
              {tr("ecoliCore", { count: String(graphClasses.core) })}
              <span> · </span>
              {tr("ecoliShell", { count: String(graphClasses.shell) })}
              <span> · </span>
              {tr("ecoliCloud", { count: String(graphClasses.cloud) })}
              {graphClasses.unassigned != null ? (
                <>
                  <span> · </span>
                  {tr("ecoliUnassigned", { count: String(graphClasses.unassigned) })}
                </>
              ) : null}
            </p>
          ) : null}
          {graph ? <p className="quiet">{tr(zoomKey[state.level])}</p> : null}
          {selectedNode ? (
            <p>
              {tr("nodePick", { id: selectedNode.id, length: String(selectedNode.length) })}
              {selectedNode.occupancy != null ? <span> · {tr("ecoliOccupancy", { count: String(selectedNode.occupancy) })}</span> : null}
              {m1?.nodes[selectedNode.id] != null ? (
                <span>
                  {" · "}
                  {tr("modelNodeRisk", {
                    p: m1.nodes[selectedNode.id].toFixed(2),
                    model: m1.model,
                  })}
                </span>
              ) : state.colorMode === "blind" ? (
                <span>
                  {" · "}
                  {tr("modelUnscored")}
                </span>
              ) : null}
              {graph ? (
                <button
                  type="button"
                  className="btn"
                  data-surface="focus-node"
                  onClick={() => setWindowRange(nodeWindow(graph, selectedNode, FOCUS_BP))}
                >
                  {tr("ecoliFocus")}
                </button>
              ) : null}
            </p>
          ) : null}
          {selectedBubble ? (
            <p>{tr(selectedBubble.kind === "tip" ? "tipPick" : "bubblePick", { count: String(selectedBubble.members.length) })}</p>
          ) : null}
          {inspectEvent ? <InspectLines event={inspectEvent} tr={tr} /> : selectedBubble && state.colorMode === "blind" ? <p className="quiet">{tr("modelUnscored")}</p> : null}
          {state.level === "base" && selectedNode?.preview ? <p className="mono">{selectedNode.preview}</p> : null}
          {gene ? <p>{tr("ecoliGene", { name: gene.name })}</p> : <p className="quiet">{tr("ecoliPick")}</p>}
        </div>
      </div>
      <div className="figure">
        <div className="scale" aria-label={tr("pane.track")}>
          <span>{scaleStart ?? tr("noCoord")}</span>
          <i className={scaleStart ? "scale-line" : "scale-line is-dim"} />
          <span>{scaleEnd ?? ""}</span>
          {graph && view ? (
            <MiniMap
              graph={graph}
              view={view}
              label={tr("minimap")}
              caption={tr("ecoliWindow", { start: grouped(view.start), end: grouped(view.end) })}
              hint={tr("minimapHint")}
              wholeLabel={tr("ecoliWhole")}
              onWindow={setWindowRange}
            />
          ) : null}
          <p className="scale-note">{tr("ecoliScaleNote")}</p>
        </div>
        <section id="graph-pane" className="bed" aria-label={tr("pane.graph")}>
          {graph ? (
            <GraphCanvas
              graph={scene?.graph ?? graph}
              selected={selectedId}
              glyphs={scene?.glyphs ?? []}
              highlight={highlight}
              viewWindow={fitted}
              fillDepth
              onView={onView}
              onSelect={onSelect}
              risk={state.colorMode === "blind" ? m1?.nodes ?? null : null}
            />
          ) : (
            <div className="bed-caption">
              <p>{tr("ecoliMissing")}</p>
            </div>
          )}
          <aside className="legend">
            <span><i className="swatch swatch-observed" />{tr("ecoliCore", { count: graphClasses ? String(graphClasses.core) : "0" })}</span>
            <span><i className="swatch swatch-alt" />{tr("ecoliShell", { count: graphClasses ? String(graphClasses.shell) : "0" })}</span>
            <span><i className="swatch swatch-bubble" />{tr("ecoliCloud", { count: graphClasses ? String(graphClasses.cloud) : "0" })}</span>
            {graphClasses?.unassigned != null ? (
              <span><i className="swatch swatch-unassigned" />{tr("ecoliUnassigned", { count: String(graphClasses.unassigned) })}</span>
            ) : null}
            {scene && scene.glyphs.length > 0 ? <span><i className="swatch swatch-bubble" />{tr("legendBubble")}</span> : null}
            {state.colorMode === "blind" && m1 ? (
              <span><i className="swatch swatch-predicted" />{tr("legendPredicted")}</span>
            ) : null}
          </aside>
        </section>
        <section className="paths" aria-label={tr("ecoliTitle")}>
          <div className="paths-gutter">
            <span>{tr("ecoliTitle")}</span>
          </div>
          <div className="paths-copy">
            {data ? (
              <div className="ecoli-strains">
                {data.strains.map((strain, index) => (
                  <button
                    key={strain.accession}
                    type="button"
                    data-surface="strain"
                    data-strain={strain.accession}
                    data-walk={selectedStrain === strain.accession ? "true" : "false"}
                    data-predicted={state.colorMode === "impute" && m2?.examples.find((item) => item.name === selected)?.predicted[index] === 1 ? "true" : "false"}
                    aria-pressed={strainPressed(gene, selectedNode, index)}
                    onClick={() => setSelectedStrain((current) => (current === strain.accession ? null : strain.accession))}
                  >
                    <b>{strain.strain}</b>
                    <span className="mono">{strain.accession}</span>
                    <span>{strainLabel(gene, selectedNode, index, tr)}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </section>
        <section className="locus" aria-label={tr("ecoliPick")}>
          <div className="locus-gutter">{tr("ecoliPick")}</div>
          <div className="locus-copy">
            {data ? (
              <ShareBars
                label={tr("ecoliNamedBar")}
                core={data.core}
                shell={data.shell}
                cloud={data.cloud}
                total={total}
                tr={tr}
              />
            ) : null}
            {graphClasses ? (
              <ShareBars
                label={tr("ecoliNodeBar")}
                core={graphClasses.core}
                shell={graphClasses.shell}
                cloud={graphClasses.cloud}
                unassigned={graphClasses.unassigned}
                total={graphTotal}
                tr={tr}
              />
            ) : null}
            {growth?.series?.length ? (
              <>
                <p className="quiet">{tr("ecoliGrowth")}</p>
                <GrowthChart series={growth.series} />
                <p className="quiet">
                  {tr("ecoliGrowthCore")} {grouped(Math.round(growth.series[growth.series.length - 1]?.core_mean ?? 0))}
                  <span> · </span>
                  {tr("ecoliGrowthPan")} {grouped(Math.round(growth.series[growth.series.length - 1]?.pan_mean ?? 0))}
                </p>
              </>
            ) : null}
            <div className="bubble-list">
              {examples.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  data-surface="gene"
                  data-gene={item.name}
                  aria-pressed={selected === item.name}
                  onClick={() => setSelected(item.name)}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <p className="quiet">{tr("ecoliMethod")}</p>
            {coverage?.pooled ? (
              <p className="quiet" data-surface="ecoli-coverage">
                {tr("modelEcoliCoverage", {
                  gbdt: fmtScore(coverage.pooled.gbdt?.auroc),
                  repeat: fmtScore(coverage.pooled.repeat?.auroc),
                  maj: fmtScore(coverage.pooled.majority?.auroc),
                  pos: grouped(coverage.n_pos ?? 0),
                  neg: grouped(coverage.n_neg ?? 0),
                })}
              </p>
            ) : null}
            {mash?.mash_non_core != null ? (
              <p className="quiet" data-surface="ecoli-mash">
                {tr("modelEcoliMash", {
                  mash: fmtScore(mash.mash_non_core),
                  mlp: fmtScore(mash.mlp_non_core),
                  maj: fmtScore(mash.majority_non_core),
                })}
              </p>
            ) : null}
            {reconcile ? (
              <>
                <p>{tr("ecoliReconcileStatus", { status: reconcile.status })}</p>
                <p className="quiet">{tr("ecoliReconcileLead")}</p>
                <div className="bubble-list">
                  {RECONCILE_CATEGORIES.map((category) => (
                    <button
                      key={category}
                      type="button"
                      data-surface="reconcile"
                      data-category={category}
                      aria-pressed={reconcileCat === category}
                      onClick={() => setReconcileCat((current) => (current === category ? null : category))}
                    >
                      {tr(catKey[category])}
                      <span> · {String(reconcile.totals?.[category] ?? 0)}</span>
                    </button>
                  ))}
                </div>
                {typeof reconcile.linear_snv_total === "number" ? (
                  <p className="quiet">{tr("ecoliLinearSnv", { n: grouped(reconcile.linear_snv_total) })}</p>
                ) : null}
                {reconcileCat && reconcileRows.length === 0 ? <p className="quiet">{tr("ecoliReconcileSites")}</p> : null}
                {reconcileCat && shownReconcile.length > 0 ? (
                  <div className="bubble-list">
                    {shownReconcile.map((row, index) => (
                      <button
                        key={`${row.strain ?? ""}-${row.pos}-${row.ref}-${row.alt}-${index}`}
                        type="button"
                        onClick={() => {
                          if (row.pos == null || !graph) return;
                          setWindowRange({
                            start: Math.max(graph.start, row.pos - FOCUS_BP),
                            end: Math.min(graph.end, row.pos + FOCUS_BP),
                          });
                        }}
                      >
                        {row.strain ? `${row.strain} · ` : ""}
                        {tr("jumpSite", { pos: grouped(row.pos ?? 0) })}
                        {" · "}
                        {tr("reconcileSite", {
                          pos: grouped(row.pos ?? 0),
                          ref: row.ref || "·",
                          alt: row.alt || "·",
                        })}
                      </button>
                    ))}
                  </div>
                ) : null}
                {reconcileCat && reconcileRows.length > shownReconcile.length ? (
                  <p className="quiet">{tr("reconcileMore", { n: grouped(reconcileRows.length - shownReconcile.length) })}</p>
                ) : null}
              </>
            ) : null}
            {failures.length ? (
              <>
                <p className="quiet">{tr("ecoliFailLead")}</p>
                <div className="bubble-list">
                  {failures.slice(0, 12).map((row, index) => (
                    <button
                      key={`${row.strain}-${row.pos}-${index}`}
                      type="button"
                      onClick={() => {
                        if (!graph) return;
                        setWindowRange({
                          start: Math.max(graph.start, row.pos - FOCUS_BP),
                          end: Math.min(graph.end, row.pos + FOCUS_BP),
                        });
                      }}
                    >
                      {tr("ecoliFailRow", {
                        strain: row.strain,
                        pos: grouped(row.pos),
                        error: row.error,
                        p: row.p.toFixed(2),
                      })}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
            {m2?.examples?.length ? (
              <>
                <p className="quiet">{tr("modelEcoliImpute")}</p>
                {m2.examples.map((item) => (
                  <p key={item.name}>
                    {item.name}
                    {data?.strains.map((strain, index) => (
                      <span key={strain.accession}>
                        {" · "}
                        {strain.strain}
                        {item.predicted[index] !== item.observed[index] ? " Δ" : ""}
                      </span>
                    ))}
                  </p>
                ))}
              </>
            ) : null}
            <ReproduceList items={reproduce} regionId="ecoli" />
          </div>
        </section>
      </div>
    </div>
  );
}

function grouped(value: number) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function fmtScore(value: number | null | undefined) {
  return value == null || Number.isNaN(value) ? "—" : value.toFixed(3);
}

function lookupEvent(m1: M1File | null, nodeId?: string | null, members?: string[]) {
  const pack = m1?.events;
  if (!pack) return null;
  const ids = [nodeId, ...(members ?? [])].filter((id): id is string => Boolean(id));
  for (const id of ids) {
    const index = pack.by_node[id];
    if (index != null && pack.events[index]) return pack.events[index];
  }
  return null;
}

function InspectLines({
  event,
  tr,
}: {
  event: M1InspectEvent;
  tr: (key: MessageKey, vars?: Record<string, string>) => string;
}) {
  const ci = event.ci;
  return (
    <>
      <p className="quiet">{tr("modelExplore")}</p>
      <p>
        {tr("modelEventProb", {
          p: event.p.toFixed(3),
          rate: event.bin_rate == null ? "—" : event.bin_rate.toFixed(3),
          lo: ci ? ci[0].toFixed(3) : "—",
          hi: ci ? ci[1].toFixed(3) : "—",
        })}
      </p>
      {(event.features ?? []).map((item) => (
        <p key={item.name} className="quiet">
          {tr("modelEventFeat", {
            name: item.name,
            value: String(item.value),
            imp: item.importance.toFixed(3),
          })}
        </p>
      ))}
      {event.in_repeat && event.repeat_name ? <p className="quiet">{tr("modelEventRepeat", { name: event.repeat_name })}</p> : null}
    </>
  );
}

function strainPressed(gene: GeneRow | null, node: { mask?: number } | null, index: number) {
  if (node) return ((node.mask ?? 0) & (1 << index)) !== 0;
  return gene ? gene.present[index] : false;
}

function strainLabel(
  gene: GeneRow | null,
  node: { mask?: number } | null,
  index: number,
  tr: (key: MessageKey) => string,
) {
  if (node) return ((node.mask ?? 0) & (1 << index)) !== 0 ? tr("ecoliPresent") : tr("ecoliAbsent");
  if (!gene) return "";
  if (gene.status?.[index] === "unmapped") return tr("ecoliUnmapped");
  return gene.present[index] ? tr("ecoliPresent") : tr("ecoliAbsent");
}

function locusWindow(graph: ViewGraph, nodeIds: string[]) {
  const wanted = new Set(nodeIds);
  const nodes = graph.nodes.filter((node) => wanted.has(node.id));
  if (!nodes.length) return null;
  const start0 = Math.min(...nodes.map((node) => originOf(node)));
  const end0 = Math.max(...nodes.map((node) => originOf(node) + node.length));
  return {
    start: Math.max(graph.start, Math.floor(start0) + 1 - PAD_BP),
    end: Math.min(graph.end, Math.ceil(end0) + PAD_BP),
  };
}

function originOf(node: ViewNode) {
  return node.backbone && node.so != null ? node.so : node.x;
}

function nodeWindow(graph: ViewGraph, node: ViewNode, pad: number) {
  const start0 = originOf(node);
  return {
    start: Math.max(graph.start, Math.floor(start0) + 1 - pad),
    end: Math.min(graph.end, Math.ceil(start0 + node.length) + pad),
  };
}

function GrowthChart({ series }: { series: { k: number; core_mean: number; pan_mean: number }[] }) {
  const max = Math.max(...series.map((row) => row.pan_mean), 1);
  const w = 220;
  const h = 80;
  const pad = 8;
  const last = series[series.length - 1]?.k ?? 1;
  const x = (k: number) => pad + ((k - 1) / Math.max(last - 1, 1)) * (w - 2 * pad);
  const y = (value: number) => h - pad - (value / max) * (h - 2 * pad);
  const line = (key: "core_mean" | "pan_mean") => series.map((row) => `${x(row.k)},${y(row[key])}`).join(" ");
  return (
    <svg className="growth-chart" viewBox={`0 0 ${w} ${h}`} role="img">
      <polyline fill="none" stroke="#9ebbd4" strokeWidth="1.6" points={line("pan_mean")} />
      <polyline fill="none" stroke="#e39a56" strokeWidth="1.6" points={line("core_mean")} />
    </svg>
  );
}

function ShareBars({
  label,
  core,
  shell,
  cloud,
  unassigned = 0,
  total,
  tr,
}: {
  label: string;
  core: number;
  shell: number;
  cloud: number;
  unassigned?: number;
  total: number;
  tr: (key: MessageKey, vars?: Record<string, string>) => string;
}) {
  return (
    <div className="ecoli-bars" aria-label={label}>
      <p>{label}</p>
      <div className="ecoli-track">
        <i className="ecoli-core" style={{ width: `${(core / total) * 100}%` }} />
        <i className="ecoli-shell" style={{ width: `${(shell / total) * 100}%` }} />
        <i className="ecoli-cloud" style={{ width: `${(cloud / total) * 100}%` }} />
        {unassigned > 0 ? <i className="ecoli-unassigned" style={{ width: `${(unassigned / total) * 100}%` }} /> : null}
      </div>
      <p>
        {tr("ecoliCore", { count: String(core) })}
        <span> · </span>
        {tr("ecoliShell", { count: String(shell) })}
        <span> · </span>
        {tr("ecoliCloud", { count: String(cloud) })}
        {unassigned > 0 ? (
          <>
            <span> · </span>
            {tr("ecoliUnassigned", { count: String(unassigned) })}
          </>
        ) : null}
      </p>
    </div>
  );
}
