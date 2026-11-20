import { useCallback, useEffect, useMemo, useState } from "react";
import { backboneColumns } from "../model/link";
import { RECONCILE_CATEGORIES, callIsObserved, categoryCounts, type AlleleMatrix, type HumanM2View, type ReconcileCategory, type ReconcileFile } from "../model/alleles";
import { type ColorMode, type Level } from "../model/logic";
import type { MessageKey } from "../model/messages";
import type { ModelCard } from "../model/models";
import { crumbTrail, findBubbles, nestUpTo, sceneFor, type Crumb } from "../model/zoom";
import { EcoliFigure } from "./Ecoli";
import { GraphCanvas } from "./GraphCanvas";
import { IconStar } from "./icons";
import { useRegionGraph, type ViewGraph } from "./regionGraph";
import { ReproduceList } from "./Reproduce";
import type { ReproduceFile, ReproduceItem } from "../model/reproduce";
import { CrumbNav, MiniMap, levelMessage } from "./Trail";
import { useUi } from "./useUi";

const colorKey: Record<ColorMode, MessageKey> = {
  frequency: "color.frequency",
  bubble: "color.bubble",
  gene: "color.gene",
  repeat: "color.repeat",
  reconcile: "color.reconcile",
  blind: "color.blind",
  impute: "color.impute",
};

const zoomKey: Record<Level, MessageKey> = {
  overview: "zoom.overview",
  chain: "zoom.chain",
  node: "zoom.node",
  base: "zoom.base",
};

type LocusTab = "bubbles" | "matrix" | "compare" | "genes" | "literature" | "reconcile" | "models";

const locusTabKey: Record<LocusTab, MessageKey> = {
  bubbles: "tab.bubbles",
  matrix: "tab.matrix",
  compare: "tab.compare",
  genes: "tab.genes",
  literature: "tab.literature",
  reconcile: "tab.reconcile",
  models: "tab.models",
};

const catKey: Record<ReconcileCategory, MessageKey> = {
  match: "cat.match",
  graph_only: "cat.graph_only",
  linear_only: "cat.linear_only",
  allele_mismatch: "cat.allele_mismatch",
  incomparable: "cat.incomparable",
};

const hintKey: Record<ColorMode, MessageKey> = {
  frequency: "colorHint.frequency",
  bubble: "colorHint.bubble",
  gene: "colorHint.gene",
  repeat: "colorHint.repeat",
  reconcile: "colorHint.reconcile",
  blind: "colorHint.blind",
  impute: "colorHint.impute",
};

export function Figure() {
  const { state, vm, tr, dispatch } = useUi();
  const region = vm.region;
  const windowText = vm.windowText;
  const favored = region ? state.favorites.includes(region.id) : false;
  const { graph, phase } = useRegionGraph(region?.id ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedGene, setSelectedGene] = useState<string | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const [genes, setGenes] = useState<ReferenceGene[] | null>(null);
  const [alleles, setAlleles] = useState<AlleleMatrix | null>(null);
  const [humanM2, setHumanM2] = useState<HumanM2View | null>(null);
  const [reconcile, setReconcile] = useState<ReconcileFile | null>(null);
  const [panel, setPanel] = useState<LocusTab>("bubbles");
  const [reconcileCat, setReconcileCat] = useState<ReconcileCategory | null>(null);
  const [models, setModels] = useState<ModelCard | null>(null);
  const [reproduce, setReproduce] = useState<ReproduceItem[]>([]);
  const [windowRange, setWindowRange] = useState<{ start: number; end: number } | null>(null);
  const [visibleRange, setVisibleRange] = useState<{ start: number; end: number } | null>(null);
  const onSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    setSelectedGene(null);
    if (!id?.startsWith("b:") || state.level !== "chain") return;
    setOpen((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }, [state.level]);
  useEffect(() => {
    setSelectedId(null);
    setSelectedGene(null);
    setWindowRange(null);
    setVisibleRange(null);
    setPanel("bubbles");
    setReconcileCat(null);
  }, [region?.id]);
  const onView = useCallback((range: { start: number; end: number }) => {
    setVisibleRange((current) =>
      current && current.start === range.start && current.end === range.end ? current : range,
    );
  }, []);
  useEffect(() => setOpen([]), [region?.id, state.level]);
  useEffect(() => {
    if (!region || region.status !== "extracted") {
      setGenes(null);
      setAlleles(null);
      setHumanM2(null);
      setReconcile(null);
      return;
    }
    let cancel = false;
    const id = region.id;
    fetch(`/regions/${id}.genes.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { genes?: ReferenceGene[] } | null) => {
        if (!cancel) setGenes(payload?.genes ?? null);
      })
      .catch(() => {
        if (!cancel) setGenes(null);
      });
    fetch(`/regions/${id}.alleles.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: AlleleMatrix | null) => {
        if (!cancel) setAlleles(payload);
      })
      .catch(() => {
        if (!cancel) setAlleles(null);
      });
    fetch(`/regions/${id}.m2.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: HumanM2View | null) => {
        if (!cancel) setHumanM2(payload);
      })
      .catch(() => {
        if (!cancel) setHumanM2(null);
      });
    fetch(`/regions/${id}.reconcile.json`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ReconcileFile | null) => {
        if (!cancel) setReconcile(payload);
      })
      .catch(() => {
        if (!cancel) setReconcile(null);
      });
    return () => {
      cancel = true;
    };
  }, [region]);
  useEffect(() => {
    let cancel = false;
    fetch("/models.json")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ModelCard | null) => {
        if (!cancel) setModels(payload);
      })
      .catch(() => {
        if (!cancel) setModels(null);
      });
    fetch("/regions/reproduce.json")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ReproduceFile | null) => {
        if (!cancel) setReproduce(payload?.items ?? []);
      })
      .catch(() => {
        if (!cancel) setReproduce([]);
      });
    return () => {
      cancel = true;
    };
  }, []);
  const scene = useMemo(() => {
    if (!graph) return null;
    const bubbles = findBubbles(graph.nodes, graph.edges);
    const drawn = sceneFor(state.level, graph.nodes, bubbles, open);
    const ids = new Set(drawn.nodeIds);
    return {
      bubbles,
      glyphs: drawn.glyphs,
      graph: {
        ...graph,
        nodes: graph.nodes.filter((node) => ids.has(node.id)),
        edges: graph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)),
      },
    };
  }, [graph, open, state.level]);
  const selectedNode = graph?.nodes.find((node) => node.id === selectedId) ?? null;
  const selectedBubble = scene?.bubbles.find((bubble) => bubble.id === selectedId) ?? null;
  const activeGene = genes?.find((gene) => gene.symbol === selectedGene) ?? null;
  const pressed = new Set(
    activeGene
      ? activeGene.backbone
      : selectedBubble
        ? selectedBubble.touches
        : selectedNode?.backbone
          ? [selectedNode.id]
          : [],
  );
  const showGraph = state.viewMode === "empty" && graph != null && phase === "ready";
  const trail = crumbTrail(state.level, scene?.bubbles ?? [], open);
  const view = visibleRange ?? windowRange ?? (graph ? { start: graph.start, end: graph.end } : null);
  const onCrumb = (crumb: Crumb) => {
    if (crumb.kind === "region") {
      dispatch({ type: "setLevel", level: "overview" });
      setOpen([]);
      return;
    }
    if (crumb.kind === "level" && crumb.level) {
      dispatch({ type: "setLevel", level: crumb.level });
      if (crumb.level !== "chain") setOpen([]);
      return;
    }
    if (crumb.kind === "bubble" && crumb.bubbleId && scene) {
      dispatch({ type: "setLevel", level: "chain" });
      setOpen(nestUpTo(scene.bubbles, crumb.bubbleId));
    }
  };
  const dash = windowText ? windowText.lastIndexOf("-") : -1;
  const scaleStart = windowText && dash > 0 ? windowText.slice(0, dash) : null;
  const scaleEnd = windowText && dash > 0 ? windowText.slice(dash + 1) : null;
  if (vm.ecoli) return <EcoliFigure />;

  return (
    <div className="sheet">
      <div className="lead">
        <div className="lead-copy">
          {state.viewMode === "error" ? (
            <p><b>{tr("errorKicker")}</b></p>
          ) : state.viewMode === "loading" ? (
            <p><b>{tr("loadingKicker")}</b></p>
          ) : region && windowText ? (
            <>
              <p>
                <b>{region.symbol}</b>
                <span className="mono">{windowText}</span>
                <span className="tag">{showGraph ? tr("extracted") : tr("notExtracted")}</span>
              </p>
              <CrumbNav
                symbol={region.symbol}
                crumbs={trail}
                bubbles={scene?.bubbles ?? []}
                label={tr("crumbNav")}
                levelLabel={(level) => tr(levelMessage(level))}
                bubbleLabel={(count) => tr("crumbBubble", { count })}
                tipLabel={(count) => tr("crumbTip", { count })}
                onCrumb={onCrumb}
              />
              <p className="quiet">{showGraph ? tr("layoutNote") : tr("fromConfig")}</p>
              {showGraph && graph ? (
                <p>{tr("cutStats", { nodes: String(graph.node_count), edges: String(graph.edge_count), backbone: String(graph.backbone_count) })}</p>
              ) : null}
              {showGraph ? <p className="quiet">{tr(zoomKey[state.level])}</p> : null}
              {showGraph && selectedNode ? (
                <p>
                  {tr("nodePick", { id: selectedNode.id, length: String(selectedNode.length) })}
                  {selectedNode.so != null ? <span className="mono"> SO {selectedNode.so}</span> : null}
                </p>
              ) : null}
              {showGraph && selectedBubble ? (
                <p>
                  {tr(selectedBubble.kind === "tip" ? "tipPick" : "bubblePick", { count: String(selectedBubble.members.length) })}
                  {state.level === "chain" && open.includes(selectedBubble.id) ? (
                    <button type="button" className="btn" onClick={() => setOpen((current) => current.filter((id) => id !== selectedBubble.id))}>
                      {tr("collapseBubble")}
                    </button>
                  ) : null}
                </p>
              ) : null}
              {showGraph && selectedBubble && (state.colorMode === "blind" || state.colorMode === "impute") ? (
                <p className="quiet">{tr("modelNoProb")}</p>
              ) : null}
              {state.level === "base" && selectedNode?.preview ? <p className="mono">{selectedNode.preview}</p> : null}
              {showGraph && activeGene ? (
                <p>
                  {tr("genePick", { symbol: activeGene.symbol, start: grouped(activeGene.start), end: grouped(activeGene.end) })}
                </p>
              ) : null}
              {showGraph && selectedBubble && geneHits(selectedBubble, genes).length > 0 ? (
                <p className="quiet">{tr("geneLine", { symbols: geneHits(selectedBubble, genes).join(state.locale === "zh" ? "、" : ", ") })}</p>
              ) : null}
              {showGraph && !selectedNode && !selectedBubble && !activeGene ? <p className="quiet">{tr("nodeNone")}</p> : null}
            </>
          ) : (
            <p>{tr("pickSegment")}</p>
          )}
          {state.importError ? <p role="alert">{tr(state.importError)}</p> : null}
        </div>
        <div className="lead-actions">
          {region ? (
            <button
              type="button"
              className="icon-btn"
              aria-pressed={favored}
              aria-label={favored ? tr("unstar") : tr("star")}
              onClick={() => dispatch({ type: "toggleFavorite", id: region.id })}
            >
              <IconStar filled={favored} />
            </button>
          ) : null}
          {region && state.viewMode === "empty" && !showGraph ? (
            <button type="button" className="btn-weft" onClick={() => dispatch({ type: "requestExtract" })}>
              {tr("extract")}
            </button>
          ) : null}
          {state.viewMode !== "empty" ? (
            <button type="button" className="btn" onClick={() => dispatch({ type: "setViewMode", mode: "empty" })}>
              {tr("backToEmpty")}
            </button>
          ) : null}
        </div>
      </div>

      <details className="note">
        <summary>{tr("notes")}</summary>
        <textarea
          className="notes"
          value={state.notes}
          placeholder={tr("notesPlaceholder")}
          aria-label={tr("notes")}
          onChange={(event) => dispatch({ type: "setNotes", notes: event.target.value })}
        />
      </details>

      <div className="figure">
        <div className="scale" aria-label={tr("pane.track")}>
          <span>{scaleStart ?? tr("noCoord")}</span>
          <i className={scaleStart ? "scale-line" : "scale-line is-dim"} />
          <span>{scaleEnd ?? ""}</span>
          {showGraph && graph && view ? (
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
          {showGraph && graph ? (
            <BackboneTrack graph={graph} pressed={pressed} onSelect={onSelect} />
          ) : null}
          {showGraph && genes && genes.length > 0 ? (
            <GeneTrack
              graph={graph!}
              genes={genes}
              selected={selectedGene}
              label={tr("geneTrack")}
              onSelect={(symbol) => {
                setSelectedId(null);
                setSelectedGene(symbol);
              }}
            />
          ) : null}
          <p className="scale-note">{tr("trackWindowNote")}</p>
        </div>

        <section id="graph-pane" className="bed" aria-label={tr("pane.graph")}>
          <div className="loom-warp" />
          {state.viewMode === "loading" ? (
            <div className="bed-caption">
              <p className="kicker">{tr("loadingTitle")}</p>
              <div className="skel" style={{ width: "46%" }} />
              <div className="skel" style={{ width: "28%" }} />
              <div className="skel" style={{ width: "62%" }} />
              <p>{tr("loadingBody")}</p>
            </div>
          ) : state.viewMode === "error" ? (
            <div className="bed-caption">
              <p>{tr("errorBody")}</p>
            </div>
          ) : showGraph && graph ? (
            <GraphCanvas
              graph={scene?.graph ?? graph}
              selected={selectedId}
              glyphs={scene?.glyphs ?? []}
              viewWindow={windowRange}
              onView={onView}
              onSelect={onSelect}
            />
          ) : (
            <div className="bed-caption">
              {region ? <p>{tr("graphRegionLead", { symbol: region.symbol })}</p> : null}
              <p>{phase === "loading" ? tr("loadingBody") : tr("graphEmptyBody")}</p>
            </div>
          )}
          <aside className="legend" aria-label={tr("colorLabel")}>
            {showGraph ? (
              <>
                <span><i className="swatch swatch-observed" />{tr("legendBackbone")}</span>
                <span><i className="swatch swatch-alt" />{tr("legendAlt")}</span>
                {scene && scene.glyphs.length > 0 ? <span><i className="swatch swatch-bubble" />{tr("legendBubble")}</span> : null}
                {state.colorMode === "blind" || state.colorMode === "impute" ? (
                  <>
                    <span><i className="swatch swatch-observed" />{tr("legendObserved")}</span>
                    <span><i className="swatch swatch-predicted" />{tr("legendPredicted")}</span>
                  </>
                ) : null}
              </>
            ) : (
              <>
                <span><i className="swatch swatch-observed" />{tr("legendObserved")}</span>
                <span><i className="swatch swatch-predicted" />{tr("legendPredicted")}</span>
              </>
            )}
            <span>{tr("legendNoScores")}</span>
            <span title={tr(hintKey[state.colorMode])}>{tr(colorKey[state.colorMode])}</span>
          </aside>
        </section>

        <section className="paths" aria-label={tr("pane.matrix")}>
          <div className="paths-gutter">
            <span>{tr("pathsLabel")}</span>
            {showGraph && graph ? <b>{graph.reference}</b> : region ? <b>{region.symbol}</b> : <span>{tr("pathsNone")}</span>}
          </div>
          <div className="paths-copy">
            {showGraph && graph ? (
              <>
                <p>{tr("refRow")}</p>
                <p>{tr("noWalks", { count: String(graph.path_count) })}</p>
                <BackboneRow graph={graph} pressed={pressed} onSelect={onSelect} />
              </>
            ) : (
              <>
                {region ? <p>{tr("matrixRegionLead", { symbol: region.symbol })}</p> : null}
                <p>{tr("matrixEmptyBody")}</p>
                <p>{tr("asideEmpty")}</p>
              </>
            )}
          </div>
        </section>

        {showGraph && scene ? (
          <section className="locus" aria-label={tr(locusTabKey[panel])}>
            <div className="locus-gutter">
              <div className="locus-tabs" role="tablist">
                {(Object.keys(locusTabKey) as LocusTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    data-surface="locus-tab"
                    data-tab={tab}
                    aria-selected={panel === tab}
                    onClick={() => setPanel(tab)}
                  >
                    {tr(locusTabKey[tab])}
                  </button>
                ))}
              </div>
            </div>
            <div className="locus-copy">
              {panel === "bubbles" ? (
                <>
                  <div className="bubble-list">
                    {scene.bubbles.map((bubble) => (
                      <button
                        key={bubble.id}
                        type="button"
                        data-surface="bubble"
                        data-bubble={bubble.id}
                        aria-pressed={selectedId === bubble.id}
                        onClick={() => onSelect(bubble.id)}
                      >
                        {bubble.kind === "tip"
                          ? tr("tipRow", { count: String(bubble.members.length), start: grouped(bubble.start) })
                          : tr("bubbleRow", {
                              count: String(bubble.members.length),
                              start: grouped(bubble.start),
                              end: grouped(bubble.end),
                            })}
                      </button>
                    ))}
                  </div>
                  {genes && genes.length > 0 ? (
                    <p>{tr("geneLine", { symbols: genes.map((gene) => gene.symbol).join(state.locale === "zh" ? "、" : ", ") })}</p>
                  ) : null}
                </>
              ) : null}
              {panel === "matrix" ? (
                <>
                  <p>{tr("matrixHapRows", { count: String(alleles?.haplotype_count ?? alleles?.haplotypes.length ?? 0) })}</p>
                  {alleles && alleles.site_count ? (
                    <p>
                      {tr("matrixWaveLead", {
                        sites: String(alleles.site_count),
                        mapped: String(alleles.mapped_site_count ?? 0),
                        unmapped: String(alleles.unmapped_site_count ?? 0),
                      })}
                    </p>
                  ) : (
                    <p className="quiet">{tr("matrixEmptyBody")}</p>
                  )}
                  <div className="allele-head">
                    {scene.bubbles.map((bubble) => (
                      <button
                        key={bubble.id}
                        type="button"
                        data-surface="matrix-col"
                        data-bubble={bubble.id}
                        aria-pressed={selectedId === bubble.id}
                        onClick={() => onSelect(bubble.id)}
                      >
                        {bubble.kind === "tip" ? tr("tipPick", { count: String(bubble.members.length) }) : tr("bubblePick", { count: String(bubble.members.length) })}
                      </button>
                    ))}
                  </div>
                  {alleles?.bubble_calls?.length ? (
                    <div className="allele-grid" data-surface="allele-grid">
                      {alleles.haplotypes.map((name, row) => (
                        <div className="matrix-row" key={name}>
                          <span className="matrix-hap">{name}</span>
                          {scene.bubbles.map((bubble) => {
                            const col = alleles.bubble_ids?.indexOf(bubble.id) ?? -1;
                            const observedCode = col >= 0 ? alleles.bubble_calls?.[row]?.[col] ?? "." : "u";
                            const predictedCode = col >= 0 ? humanM2?.bubble_predicted[row]?.[col] : undefined;
                            const showPredicted = state.colorMode === "impute" && Boolean(predictedCode);
                            const code = showPredicted && predictedCode ? predictedCode : observedCode;
                            const observed = callIsObserved(observedCode);
                            const label = code === "u" ? tr("matrixCellUnmapped") : showPredicted ? tr("matrixCellPredicted", { allele: code }) : observed ? tr("matrixCellObserved", { allele: code }) : tr("matrixCellUnknown");
                            return (
                              <button
                                key={`${name}-${bubble.id}`}
                                type="button"
                                data-surface="matrix-cell"
                                data-bubble={bubble.id}
                                data-call={code}
                                data-observed={observed ? "true" : "false"}
                                data-predicted={showPredicted ? "true" : "false"}
                                aria-label={`${name} ${label}`}
                                aria-pressed={selectedId === bubble.id}
                                onClick={() => onSelect(bubble.id)}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p>{tr("noRows")}</p>
                  )}
                  <button
                    type="button"
                    className="btn"
                    data-surface="impute"
                    disabled={!humanM2}
                    onClick={() => dispatch({ type: "setColorMode", mode: "impute" })}
                  >
                    {tr("modelImpute")}
                  </button>
                  <p className="quiet">{humanM2 ? tr("modelImputeWave") : tr("modelImputeOff")}</p>
                </>
              ) : null}
              {panel === "compare" ? (
                <>
                  <p>
                    {tr("hapA")}
                    <span> · </span>
                    {tr("noneChosen")}
                    <span> · </span>
                    {tr("hapB")}
                    <span> · </span>
                    {tr("noneChosen")}
                  </p>
                  <button type="button" className="btn" data-surface="compare-add" disabled>
                    {tr("addCompare")}
                  </button>
                  <p className="quiet">{tr("compareEmpty")}</p>
                </>
              ) : null}
              {panel === "genes" ? (
                <>
                  <div className="bubble-list">
                    {(genes ?? []).map((gene) => (
                      <button
                        key={`${gene.symbol}-${gene.start}`}
                        type="button"
                        data-surface="gene"
                        data-gene={gene.symbol}
                        aria-pressed={selectedGene === gene.symbol}
                        onClick={() => {
                          setSelectedId(null);
                          setSelectedGene(gene.symbol);
                        }}
                      >
                        {gene.symbol}
                      </button>
                    ))}
                  </div>
                  {activeGene ? <p>{tr("genePick", { symbol: activeGene.symbol, start: grouped(activeGene.start), end: grouped(activeGene.end) })}</p> : null}
                  <p className="quiet">{tr("geneCopiesUnknown")}</p>
                  <p className="quiet">{tr("geneCaveat")}</p>
                </>
              ) : null}
              {panel === "literature" ? <ReproduceList items={reproduce} regionId={region?.id ?? null} /> : null}
              {panel === "reconcile" ? (
                <>
                  <p>{tr("reconcileStatus", { status: reconcile?.status ?? "not_compared" })}</p>
                  <p className="quiet">{tr("reconcileNone")}</p>
                  <div className="bubble-list">
                    {RECONCILE_CATEGORIES.map((category) => (
                      <button
                        key={category}
                        type="button"
                        data-surface="reconcile"
                        data-category={category}
                        aria-pressed={reconcileCat === category}
                        onClick={() => setReconcileCat(category)}
                      >
                        {tr(catKey[category])}
                        <span> · {categoryCounts(reconcile?.records ?? [])[category]}</span>
                      </button>
                    ))}
                  </div>
                  {reconcileCat ? <p>{tr("reconcileSites")}</p> : null}
                </>
              ) : null}
              {panel === "models" ? (
                <>
                  <p>{tr("modelM1Gate")}</p>
                  <p>{models?.gates.m2_train ? tr("modelM2GateOpen") : tr("modelM2Gate")}</p>
                  <p className="quiet">{tr("modelGatesNote")}</p>
                  {models?.metrics?.human_m2?.site_block ? (
                    <>
                      <p className="quiet">{tr("modelHumanLead", { method: models.metrics.human_m2.deployed ?? "majority" })}</p>
                      {(["gru", "li_stephens", "nn", "majority"] as const).map((name) => {
                        const row = models.metrics?.human_m2?.site_block?.[name];
                        if (!row || row.accuracy_mean == null) return null;
                        return (
                          <p key={name} className="quiet">
                            {tr("modelHumanM2", {
                              name,
                              acc: fmtScore(row.accuracy_mean),
                              maj: fmtScore(models.metrics?.human_m2?.site_block?.majority?.accuracy_mean),
                            })}
                          </p>
                        );
                      })}
                      {(() => {
                        const deployed = models.metrics?.human_m2?.deployed ?? "nn";
                        const paired = models.metrics?.human_m2?.paired?.[deployed];
                        if (!paired) return null;
                        return (
                          <p className="quiet">
                            {tr("modelHumanM2Delta", {
                              name: deployed,
                              delta: fmtScore(paired.mean),
                              lo: fmtScore(paired.ci?.[0]),
                              hi: fmtScore(paired.ci?.[1]),
                            })}
                          </p>
                        );
                      })()}
                    </>
                  ) : null}
                  {models?.metrics?.m1 ? (
                    <>
                      <p className="quiet">{tr("modelEcoliLead")}</p>
                      {models.metrics.m1_ablation_auroc?.no_occ != null && models.metrics.m1_ablation_auroc.full != null ? (
                        <p className="quiet">
                          {tr("modelEcoliAblation", {
                            noOcc: fmtScore(models.metrics.m1_ablation_auroc.no_occ),
                            full: fmtScore(models.metrics.m1_ablation_auroc.full),
                          })}
                        </p>
                      ) : null}
                      {models.metrics.m1_audit_auroc?.type_only != null || models.metrics.m1_covered?.auroc != null ? (
                        <p className="quiet">
                          {tr("modelEcoliAudit", {
                            typeAuc: fmtScore(typeof models.metrics.m1_audit_auroc?.type_only === "number" ? models.metrics.m1_audit_auroc.type_only : null),
                            covered: fmtScore(models.metrics.m1_covered?.auroc),
                            noIai: fmtScore(models.metrics.m1_no_iai39?.without),
                          })}
                        </p>
                      ) : null}
                      {models.metrics.m2_gene_block?.mlp ? (
                        <p className="quiet">
                          {tr("modelEcoliGeneBlock", {
                            mlp: fmtScore(models.metrics.m2_gene_block.mlp.accuracy_mean),
                            maj: fmtScore(models.metrics.m2_gene_block.majority?.accuracy_mean),
                            nonCore: fmtScore(models.metrics.m2_gene_block.non_core?.mlp?.mean),
                          })}
                        </p>
                      ) : null}
                      {models.metrics.m2_paired?.["random:0.2"]?.accuracy ? (
                        <p className="quiet">
                          {tr("modelEcoliM2Delta", {
                            delta: fmtScore(models.metrics.m2_paired["random:0.2"].accuracy.mean),
                            lo: fmtScore(models.metrics.m2_paired["random:0.2"].accuracy.ci?.[0]),
                            hi: fmtScore(models.metrics.m2_paired["random:0.2"].accuracy.ci?.[1]),
                            shell: fmtScore(models.metrics.m2_paired["random:0.2"].shell?.mean),
                            cloud: fmtScore(models.metrics.m2_paired["random:0.2"].cloud?.mean),
                          })}
                        </p>
                      ) : null}
                      {Object.entries(models.metrics.m1)
                        .filter(([, row]) => typeof row.auroc === "number")
                        .map(([name, row]) => (
                        <p key={name}>
                          {tr("modelEcoliM1", {
                            name,
                            auroc: fmtScore(row.auroc),
                            auprc: fmtScore(row.auprc),
                          })}
                        </p>
                      ))}
                      {models.metrics.m2
                        ? Object.entries(models.metrics.m2).flatMap(([mask, methods]) =>
                            Object.entries(methods).map(([name, row]) => (
                              <p key={`${mask}-${name}`}>
                                {tr("modelEcoliM2", {
                                  mask,
                                  name,
                                  acc: fmtScore(row.accuracy_mean),
                                })}
                              </p>
                            )),
                          )
                        : null}
                    </>
                  ) : (
                    <>
                      <p className="quiet">{tr("modelNoScores")}</p>
                      <p className="quiet">{tr("modelNoMetrics")}</p>
                    </>
                  )}
                  <label className="model-threshold">
                    <span>{tr("modelThreshold")}</span>
                    <input type="range" min={0} max={100} value={Math.round((models?.threshold ?? 0) * 100)} disabled data-surface="threshold" aria-label={tr("modelThreshold")} />
                  </label>
                  <p>{tr("modelBlindCount", { count: String(models?.blind_spot_count ?? 0) })}</p>
                </>
              ) : null}
            </div>
          </section>
        ) : null}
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

function geneHits(bubble: { start: number; end: number }, genes: ReferenceGene[] | null) {
  if (!genes) return [];
  return genes
    .filter((gene) => bubble.start < gene.end && gene.start - 1 < bubble.end)
    .map((gene) => gene.symbol);
}

interface ReferenceGene {
  symbol: string;
  start: number;
  end: number;
  backbone: string[];
}

function GeneTrack({
  graph,
  genes,
  selected,
  label,
  onSelect,
}: {
  graph: ViewGraph;
  genes: ReferenceGene[];
  selected: string | null;
  label: string;
  onSelect: (symbol: string) => void;
}) {
  const origin = graph.start - 1;
  const span = Math.max(graph.end - origin, 1);
  return (
    <div className="gene-bar" aria-label={label}>
      {genes.map((gene) => {
        const start0 = Math.max(gene.start - 1, origin);
        const end0 = Math.min(gene.end, graph.end);
        if (end0 <= start0) return null;
        return (
          <button
            key={`${gene.symbol}-${gene.start}`}
            type="button"
            data-surface="gene"
            data-gene={gene.symbol}
            aria-pressed={selected === gene.symbol}
            aria-label={gene.symbol}
            title={gene.symbol}
            style={{
              left: `${((start0 - origin) / span) * 100}%`,
              width: `${((end0 - start0) / span) * 100}%`,
            }}
            onClick={() => onSelect(gene.symbol)}
          />
        );
      })}
    </div>
  );
}

function BackboneTrack({
  graph,
  pressed,
  onSelect,
}: {
  graph: ViewGraph;
  pressed: Set<string>;
  onSelect: (id: string | null) => void;
}) {
  const origin = graph.start - 1;
  const span = Math.max(graph.end - origin, 1);
  return (
    <div className="track-bar">
      {backboneColumns(graph.nodes).map((node) => (
        <button
          key={node.id}
          type="button"
          data-surface="track"
          data-node={node.id}
          aria-pressed={pressed.has(node.id)}
          aria-label={node.id}
          style={{
            left: `${(((node.so ?? origin) - origin) / span) * 100}%`,
            width: `${(node.length / span) * 100}%`,
          }}
          onClick={() => onSelect(node.id)}
        />
      ))}
    </div>
  );
}

function BackboneRow({
  graph,
  pressed,
  onSelect,
}: {
  graph: ViewGraph;
  pressed: Set<string>;
  onSelect: (id: string | null) => void;
}) {
  return (
    <div className="matrix-row">
      {backboneColumns(graph.nodes).map((node) => (
        <button
          key={node.id}
          type="button"
          data-surface="matrix"
          data-node={node.id}
          aria-pressed={pressed.has(node.id)}
          aria-label={node.id}
          style={{ flexGrow: node.length }}
          onClick={() => onSelect(node.id)}
        />
      ))}
    </div>
  );
}
