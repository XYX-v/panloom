import { useCallback, useEffect, useMemo, useState } from "react";
import { publicUrl } from "../model/asset";
import { backboneColumns } from "../model/link";
import { RECONCILE_CATEGORIES, callIsObserved, categoryCounts, waveFreqTints, type AlleleMatrix, type HumanM2View, type ReconcileCategory, type ReconcileFile, type ReconcileStrata } from "../model/alleles";
import { type ColorMode, type Level } from "../model/logic";
import type { MessageKey } from "../model/messages";
import type { ModelCard } from "../model/models";
import { crumbTrail, findBubbles, nestUpTo, sceneFor, type Crumb } from "../model/zoom";
import { EcoliFigure } from "./Ecoli";
import { GraphCanvas } from "./GraphCanvas";
import { IconStar } from "./icons";
import { bubbleBed, bubbleCsv, clusterOrder, compareBed, compareVcf, downloadText, reconcileVcf, subgraphGfa, waveDiffs } from "./exportCut";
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

type LocusTab = "bubbles" | "matrix" | "compare" | "genes" | "occupancy" | "literature" | "reconcile" | "models";

type AttentionCard = {
  tau?: number;
  attention?: number;
  nn?: number;
  majority?: number;
  beats_nn_and_majority?: boolean;
  deployed_on_figure?: string;
};

type HybridCard = {
  tau?: number;
  threshold?: number;
  hybrid?: number | null;
  attention?: number | null;
  nn?: number | null;
  majority?: number | null;
  bins?: Record<string, { hybrid?: number | null; attention?: number | null; nn?: number | null; n_scored?: number | null }>;
  paired_vs_attention?: { mean?: number | null; ci?: [number, number] | null };
  paired_vs_nn?: { mean?: number | null; ci?: [number, number] | null };
  beats_attention_and_nn?: boolean;
  no_bin_loss?: boolean;
  deployed_on_figure?: string;
};

type AttentionV2Card = {
  tau?: number;
  beta?: number;
  k?: string | number;
  m?: string | number;
  attention_v2?: number | null;
  attention?: number | null;
  nn?: number | null;
  majority?: number | null;
  bins?: Record<string, { attention_v2?: number | null; attention?: number | null; nn?: number | null; n_scored?: number | null }>;
  paired_vs_attention?: { mean?: number | null; ci?: [number, number] | null };
  paired_vs_nn?: { mean?: number | null; ci?: [number, number] | null };
  beats_attention?: boolean;
  rare_ge_attention?: boolean;
  deployed_on_figure?: string;
};

type AttentionMaskCard = {
  tau?: number;
  repeats?: number;
  masks?: Record<string, { majority?: number | null; nn?: number | null; attention?: number | null }>;
  leakage?: Record<string, { nn_drop?: number | null; attention_drop?: number | null }>;
};

type MashCard = {
  mash_non_core?: number;
  mlp_non_core?: number;
  majority_non_core?: number;
  beats_mlp_and_majority_non_core?: boolean;
  deployed_on_figure?: string;
};

type MatchedCard = {
  coverage_m1_train?: boolean;
  deployed?: string;
  cut?: string;
  n?: number;
  n_pos?: number;
  n_neg?: number;
  gbdt?: number | null;
  type_snp?: number | null;
  delta?: number | null;
  lo?: number | null;
  hi?: number | null;
  in_bed_n_pos?: number;
  in_bed_n_neg?: number;
  weighted_minus_freq?: number | null;
  weighted_type_snp?: number | null;
  gate?: string;
};

type Hg002Card = {
  hg002_m1_train?: boolean;
  deployed?: string | null;
  n?: number;
  n_pos?: number;
  n_neg?: number;
  ad?: number | null;
  gbdt?: number | null;
  type_snp?: number | null;
  delta?: number | null;
  lo?: number | null;
  hi?: number | null;
  d_only?: number | null;
  a_only?: number | null;
  d_vs_a?: number | null;
  d_vs_a_lo?: number | null;
  d_vs_a_hi?: number | null;
  ablation_no_density?: number | null;
  ablation_type_only?: number | null;
  ablation_collapses_to_type_only?: boolean;
  gate?: string;
};

type Hg002V2Card = {
  hg002_m1_train?: boolean;
  deployed?: string | null;
  deployed_indel?: string | null;
  deployed_snv?: string | null;
  n?: number;
  n_pos?: number;
  n_neg?: number;
  ad?: number | null;
  type_snp?: number | null;
  best_baseline?: string | null;
  best_baseline_auroc?: number | null;
  delta?: number | null;
  lo?: number | null;
  hi?: number | null;
  indel_n?: number;
  indel_n_pos?: number;
  indel_n_neg?: number;
  indel_gbdt?: number | null;
  indel_best_baseline?: string | null;
  indel_best_baseline_auroc?: number | null;
  snv_n?: number;
  snv_n_pos?: number;
  snv_n_neg?: number;
  snv_gbdt?: number | null;
  snv_best_baseline?: string | null;
  snv_best_baseline_auroc?: number | null;
  gate?: string;
};

type M2AuditCard = {
  n_flagged_pairs?: number;
  n_split_across_folds?: number;
  constrained_attention?: number | null;
  constrained_nn?: number | null;
  rare_attention?: { mean?: number | null; n_scored?: number | null };
  rare_nn?: { mean?: number | null; n_scored?: number | null };
  mean_conf?: number | null;
  conf_accuracy?: number | null;
  conf_n?: number | null;
  conf_thr_0_9_acc?: number | null;
  conf_thr_0_9_n?: number | null;
  original_deploy_still_valid?: boolean;
};

type Hg002ExpandCard = {
  stop?: boolean;
  pilot_mb?: number;
  n_pos?: number;
  n_neg?: number;
  pos_per_mb?: number;
  extrapolated_pos_60mb?: number;
  gate?: string;
};

type WithinTypeCard = {
  ecoli_m1_train?: boolean;
  signal_survives?: boolean;
  ins?: number | null;
  del?: number | null;
  sub?: number | null;
  ins_type_only?: number | null;
  del_type_only?: number | null;
  sub_type_only?: number | null;
  nontype?: number | null;
  majority?: number | null;
};

type GbzWindow = {
  region_id?: string;
  sv_path_count?: number;
  thread_count?: number;
  fragment_count?: number;
  haplotype_sum?: number | null;
  occupancy?: {
    status?: string;
    core?: number;
    shell?: number;
    cloud?: number;
    unassigned?: number;
    n_nodes?: number;
    n_haplotypes?: number | null;
  };
  sample_map?: {
    status?: string;
    n?: number;
  };
  haplotype_trace?: {
    status?: string;
    haplotype_sum?: number | null;
    cohort_max?: number | null;
  };
};

type GiabM1Counts = {
  n?: number;
  n_in?: number;
  n_out?: number;
  n_pos_in?: number;
  n_neg_in?: number;
};

type GiabHighconf = {
  status?: string;
  windows?: Record<string, { overlap_bp?: number; window_bp?: number; fraction?: number; n_intervals?: number }>;
  m1?: GiabM1Counts & {
    status?: string;
    coverage_m1_train?: boolean;
    by_window?: Record<string, GiabM1Counts>;
  };
};

const locusTabKey: Record<LocusTab, MessageKey> = {
  bubbles: "tab.bubbles",
  matrix: "tab.matrix",
  compare: "tab.compare",
  genes: "tab.genes",
  occupancy: "tab.occupancy",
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
  const [selectedHap, setSelectedHap] = useState<string | null>(null);
  const [hapA, setHapA] = useState<string | null>(null);
  const [hapB, setHapB] = useState<string | null>(null);
  const [clusterOn, setClusterOn] = useState(true);
  const [bubbleQuery, setBubbleQuery] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  const [genes, setGenes] = useState<ReferenceGene[] | null>(null);
  const [alleles, setAlleles] = useState<AlleleMatrix | null>(null);
  const [humanM2, setHumanM2] = useState<HumanM2View | null>(null);
  const [reconcile, setReconcile] = useState<ReconcileFile | null>(null);
  const [panel, setPanel] = useState<LocusTab>("bubbles");
  const [reconcileCat, setReconcileCat] = useState<ReconcileCategory | null>(null);
  const [models, setModels] = useState<ModelCard | null>(null);
  const [strata, setStrata] = useState<ReconcileStrata | null>(null);
  const [reproduce, setReproduce] = useState<ReproduceItem[]>([]);
  const [gbz, setGbz] = useState<GbzWindow | null>(null);
  const [gbzRoster, setGbzRoster] = useState<{ status?: string; n?: number } | null>(null);
  const [giab, setGiab] = useState<GiabHighconf | null>(null);
  const [attention, setAttention] = useState<AttentionCard | null>(null);
  const [hybrid, setHybrid] = useState<HybridCard | null>(null);
  const [attentionV2, setAttentionV2] = useState<AttentionV2Card | null>(null);
  const [attentionMasks, setAttentionMasks] = useState<AttentionMaskCard | null>(null);
  const [mash, setMash] = useState<MashCard | null>(null);
  const [matched, setMatched] = useState<MatchedCard | null>(null);
  const [withinType, setWithinType] = useState<WithinTypeCard | null>(null);
  const [hg002, setHg002] = useState<Hg002Card | null>(null);
  const [hg002V2, setHg002V2] = useState<Hg002V2Card | null>(null);
  const [hg002Expand, setHg002Expand] = useState<Hg002ExpandCard | null>(null);
  const [m2Audit, setM2Audit] = useState<M2AuditCard | null>(null);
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
    setSelectedHap(null);
    setHapA(null);
    setHapB(null);
    setBubbleQuery("");
    setWindowRange(null);
    setVisibleRange(null);
    setPanel("bubbles");
    setReconcileCat(null);
    setGbz(null);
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
      setGbz(null);
      return;
    }
    let cancel = false;
    const id = region.id;
    fetch(publicUrl(`/regions/${id}.genes.json`))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { genes?: ReferenceGene[] } | null) => {
        if (!cancel) setGenes(payload?.genes ?? null);
      })
      .catch(() => {
        if (!cancel) setGenes(null);
      });
    fetch(publicUrl(`/regions/${id}.alleles.json`))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: AlleleMatrix | null) => {
        if (!cancel) setAlleles(payload);
      })
      .catch(() => {
        if (!cancel) setAlleles(null);
      });
    fetch(publicUrl(`/regions/${id}.m2.json`))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: HumanM2View | null) => {
        if (!cancel) setHumanM2(payload);
      })
      .catch(() => {
        if (!cancel) setHumanM2(null);
      });
    fetch(publicUrl(`/regions/${id}.reconcile.json`))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ReconcileFile | null) => {
        if (!cancel) setReconcile(payload);
      })
      .catch(() => {
        if (!cancel) setReconcile(null);
      });
    fetch(publicUrl(`/regions/${id}.gbz.json`))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: GbzWindow | null) => {
        if (!cancel) setGbz(payload);
      })
      .catch(() => {
        if (!cancel) setGbz(null);
      });
    return () => {
      cancel = true;
    };
  }, [region?.id]);
  useEffect(() => {
    let cancel = false;
    fetch(publicUrl("/models.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ModelCard | null) => {
        if (!cancel) setModels(payload);
      })
      .catch(() => {
        if (!cancel) setModels(null);
      });
    fetch(publicUrl("/human_m2_attention.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: AttentionCard | null) => {
        if (!cancel) setAttention(payload);
      })
      .catch(() => {
        if (!cancel) setAttention(null);
      });
    fetch(publicUrl("/human_m2_hybrid.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: HybridCard | null) => {
        if (!cancel) setHybrid(payload);
      })
      .catch(() => {
        if (!cancel) setHybrid(null);
      });
    fetch(publicUrl("/human_m2_attention_v2.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: AttentionV2Card | null) => {
        if (!cancel) setAttentionV2(payload);
      })
      .catch(() => {
        if (!cancel) setAttentionV2(null);
      });
    fetch(publicUrl("/human_m2_attention_masks.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: AttentionMaskCard | null) => {
        if (!cancel) setAttentionMasks(payload);
      })
      .catch(() => {
        if (!cancel) setAttentionMasks(null);
      });
    fetch(publicUrl("/ecoli_mash.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: MashCard | null) => {
        if (!cancel) setMash(payload);
      })
      .catch(() => {
        if (!cancel) setMash(null);
      });
    fetch(publicUrl("/human_m1_matched.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: MatchedCard | null) => {
        if (!cancel) setMatched(payload);
      })
      .catch(() => {
        if (!cancel) setMatched(null);
      });
    fetch(publicUrl("/ecoli_m1_within_type.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: WithinTypeCard | null) => {
        if (!cancel) setWithinType(payload);
      })
      .catch(() => {
        if (!cancel) setWithinType(null);
      });
    fetch(publicUrl("/human_m1_hg002_clean.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: Hg002Card | null) => {
        if (!cancel) setHg002(payload);
      })
      .catch(() => {
        if (!cancel) setHg002(null);
      });
    fetch(publicUrl("/human_m1_hg002_v2.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: Hg002V2Card | null) => {
        if (!cancel) setHg002V2(payload);
      })
      .catch(() => {
        if (!cancel) setHg002V2(null);
      });
    fetch(publicUrl("/human_m2_audit.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: M2AuditCard | null) => {
        if (!cancel) setM2Audit(payload);
      })
      .catch(() => {
        if (!cancel) setM2Audit(null);
      });
    fetch(publicUrl("/hg002_expand_pilot.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: Hg002ExpandCard | null) => {
        if (!cancel) setHg002Expand(payload);
      })
      .catch(() => {
        if (!cancel) setHg002Expand(null);
      });
    fetch(publicUrl("/regions/reproduce.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ReproduceFile | null) => {
        if (!cancel) setReproduce(payload?.items ?? []);
      })
      .catch(() => {
        if (!cancel) setReproduce([]);
      });
    fetch(publicUrl("/reconcile_strata.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: ReconcileStrata | null) => {
        if (!cancel) setStrata(payload);
      })
      .catch(() => {
        if (!cancel) setStrata(null);
      });
    fetch(publicUrl("/gbz_walks.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { gbz_samples?: { status?: string; n?: number } } | null) => {
        if (!cancel) setGbzRoster(payload?.gbz_samples ?? null);
      })
      .catch(() => {
        if (!cancel) setGbzRoster(null);
      });
    fetch(publicUrl("/giab_highconf.json"))
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: GiabHighconf | null) => {
        if (!cancel) setGiab(payload);
      })
      .catch(() => {
        if (!cancel) setGiab(null);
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
  const bubbleQueryNorm = bubbleQuery.trim().toLowerCase();
  const matchingBubbles = useMemo(() => {
    if (!scene) return new Set<string>();
    return new Set(scene.bubbles.filter((bubble) => bubbleMatches(bubble, bubbleQueryNorm, genes)).map((bubble) => bubble.id));
  }, [scene, bubbleQueryNorm, genes]);
  const filterHighlight = useMemo(() => {
    if (!scene || !bubbleQueryNorm) return null;
    const ids = new Set<string>();
    for (const bubble of scene.bubbles) {
      if (!matchingBubbles.has(bubble.id)) continue;
      for (const member of bubble.members) ids.add(member);
      for (const touch of bubble.touches) ids.add(touch);
    }
    return ids;
  }, [scene, bubbleQueryNorm, matchingBubbles]);
  const view = visibleRange ?? windowRange ?? (graph ? { start: graph.start, end: graph.end } : null);
  const reconcileCounts = useMemo(
    () => reconcile?.totals ?? categoryCounts(reconcile?.records ?? []),
    [reconcile],
  );
  const reconcileRows = useMemo(
    () => (reconcileCat ? (reconcile?.records ?? []).filter((row) => row.category === reconcileCat) : []),
    [reconcile, reconcileCat],
  );
  const shownReconcile = reconcileRows.slice(0, 40);
  const hapOrder = useMemo(() => {
    if (!alleles) return [];
    if (!clusterOn) return alleles.haplotypes.map((_, index) => index);
    return clusterOrder(alleles.haplotypes, alleles.bubble_calls);
  }, [alleles, clusterOn]);
  const compareRows = useMemo(() => {
    if (!alleles || !hapA || !hapB) return [];
    return waveDiffs(alleles, hapA, hapB);
  }, [alleles, hapA, hapB]);
  const colorHighlight = useMemo(() => {
    if (filterHighlight) return filterHighlight;
    if (state.colorMode === "gene" && activeGene) return new Set(activeGene.backbone);
    if (state.colorMode === "bubble" && selectedBubble) {
      return new Set([...selectedBubble.members, ...selectedBubble.touches]);
    }
    return null;
  }, [filterHighlight, state.colorMode, activeGene, selectedBubble]);
  const colorTints = useMemo(() => {
    if (!scene) return null;
    if (state.colorMode === "frequency" && alleles) return waveFreqTints(scene.bubbles, alleles);
    if (state.colorMode === "bubble") return bubbleTints(scene.bubbles);
    if (state.colorMode === "gene" && genes) return geneTints(genes);
    if (state.colorMode === "reconcile" && reconcile) return reconcileTints(scene.bubbles, reconcile.records);
    return null;
  }, [scene, state.colorMode, genes, reconcile, alleles]);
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
                    <button type="button" className="btn" data-surface="collapse" onClick={() => setOpen((current) => current.filter((id) => id !== selectedBubble.id))}>
                      {tr("collapseBubble")}
                    </button>
                  ) : null}
                </p>
              ) : null}
              {showGraph && selectedBubble && (state.colorMode === "blind" || state.colorMode === "impute") ? (
                <p className="quiet">{tr("modelUnscored")}</p>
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
              highlight={colorHighlight}
              tints={colorTints}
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
          <aside className="legend" aria-label={tr("legendLabel")}>
            {showGraph ? (
              <>
                {state.colorMode === "frequency" && alleles ? (
                  <>
                    <span><i className="swatch swatch-observed" />{tr("legendWaveRef")}</span>
                    <span><i className="swatch swatch-alt" />{tr("legendWaveAlt")}</span>
                  </>
                ) : (
                  <>
                    <span><i className="swatch swatch-observed" />{tr("legendBackbone")}</span>
                    <span><i className="swatch swatch-alt" />{tr("legendAlt")}</span>
                  </>
                )}
                {scene && scene.glyphs.length > 0 ? <span><i className="swatch swatch-bubble" />{tr("legendBubble")}</span> : null}
                {state.colorMode === "blind" || state.colorMode === "impute" ? (
                  <>
                    <span><i className="swatch swatch-observed" />{tr("legendObserved")}</span>
                    <span><i className="swatch swatch-predicted" />{tr("legendPredicted")}</span>
                  </>
                ) : null}
                {state.colorMode === "gene" ? <span><i className="swatch swatch-observed" />{tr("color.gene")}</span> : null}
                {state.colorMode === "reconcile" ? <span><i className="swatch swatch-alt" />{tr("color.reconcile")}</span> : null}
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
                <p data-surface="no-walks" data-path-count={graph.path_count}>{tr("noWalks", { count: String(graph.path_count) })}</p>
                {gbz && (gbz.thread_count ?? 0) > 0 ? (
                  <p data-surface="gbz-walks" data-thread-count={gbz.thread_count}>
                    {tr("gbzWalks", { threads: String(gbz.thread_count ?? 0), fragments: String(gbz.fragment_count ?? 0) })}
                  </p>
                ) : (
                  <p data-surface="gbz-walks-missing">{tr("gbzWalksMissing")}</p>
                )}
                {gbz?.occupancy?.status === "compared" ? (
                  <p data-surface="gbz-occupancy">
                    {tr("gbzOccupancy", {
                      core: String(gbz.occupancy.core ?? 0),
                      shell: String(gbz.occupancy.shell ?? 0),
                      cloud: String(gbz.occupancy.cloud ?? 0),
                      unassigned: String(gbz.occupancy.unassigned ?? 0),
                      haplotypes: String(gbz.occupancy.n_haplotypes ?? gbz.haplotype_sum ?? 0),
                    })}
                  </p>
                ) : (
                  <p data-surface="gbz-occupancy-missing">{tr("gbzOccupancyMissing")}</p>
                )}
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
                    id={`locus-tab-${tab}`}
                    data-surface="locus-tab"
                    data-tab={tab}
                    aria-selected={panel === tab}
                    aria-controls={`locus-panel-${tab}`}
                    onClick={() => setPanel(tab)}
                  >
                    {tr(locusTabKey[tab])}
                  </button>
                ))}
              </div>
            </div>
            <div className="locus-copy" role="tabpanel" id={`locus-panel-${panel}`} aria-labelledby={`locus-tab-${panel}`}>
              {panel === "bubbles" ? (
                <>
                  <label className="bubble-filter-wrap">
                    <span className="sr-only">{tr("bubbleFilter")}</span>
                    <input
                      type="search"
                      className="bubble-filter"
                      data-surface="bubble-filter"
                      value={bubbleQuery}
                      placeholder={tr("bubbleFilter")}
                      aria-label={tr("bubbleFilter")}
                      title={tr("bubbleFilterHint")}
                      onChange={(event) => setBubbleQuery(event.target.value)}
                    />
                  </label>
                  <div className="bubble-table-wrap">
                    <table className="bubble-table" data-surface="bubble-table">
                      <thead>
                        <tr>
                          <th>{tr("bubbleTable")}</th>
                          <th>{tr("bubbleKind")}</th>
                          <th>{tr("bubbleSpan")}</th>
                          <th>{tr("bubbleMembers")}</th>
                          <th>{tr("bubbleGenes")}</th>
                          <th>{tr("bubbleNested")}</th>
                          <th>{tr("bubbleReconcile")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {scene.bubbles.map((bubble) => {
                          const symbols = geneHits(bubble, genes);
                          const majority = bubbleMajority(bubble, reconcile?.records ?? []);
                          return (
                            <tr key={bubble.id} data-dim={bubbleQueryNorm && !matchingBubbles.has(bubble.id) ? "true" : "false"}>
                              <td>
                                <button
                                  type="button"
                                  data-surface="bubble"
                                  data-bubble={bubble.id}
                                  data-dim={bubbleQueryNorm && !matchingBubbles.has(bubble.id) ? "true" : "false"}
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
                              </td>
                              <td>{bubble.kind}</td>
                              <td className="mono">{grouped(bubble.start)}–{grouped(bubble.end)}</td>
                              <td>{bubble.members.length}</td>
                              <td>{symbols.join(state.locale === "zh" ? "、" : ", ") || "—"}</td>
                              <td>{bubble.parent ? "1" : "0"}</td>
                              <td>{majority ? tr(catKey[majority]) : "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="bubble-list">
                    <button type="button" className="btn" onClick={() => downloadText(`${region?.id ?? "region"}.bubbles.csv`, bubbleCsv(scene.bubbles, (bubble) => geneHits(bubble, genes), (bubble) => bubbleMajority(bubble, reconcile?.records ?? []) ?? ""))}>
                      {tr("bubbleCsv")}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        if (!graph) return;
                        downloadText(`${graph.region_id}.bubbles.bed`, bubbleBed(graph.reference, scene.bubbles));
                        downloadText(`${graph.region_id}.subgraph.gfa`, subgraphGfa(graph));
                        downloadText(
                          `${graph.region_id}.report.html`,
                          `<!doctype html><meta charset="utf-8"><title>PanLoom ${graph.region_id}</title><h1>PanLoom ${graph.region_id}</h1><p>Research and teaching only.</p><p>nodes ${graph.node_count}, edges ${graph.edge_count}, path_count ${graph.path_count}, n_records ${reconcile?.n_records ?? sumCounts(reconcileCounts)}, records_listed ${reconcile?.records_listed ?? reconcile?.records.length ?? 0}, gbz_threads ${gbz?.thread_count ?? 0}, gbz_occupancy ${gbz?.occupancy?.status ?? "not_obtained"}, giab_highconf ${giab?.status ?? "not_obtained"}</p><table><thead><tr><th>category</th><th>n</th></tr></thead><tbody>${RECONCILE_CATEGORIES.map((key) => `<tr><td>${key}</td><td>${reconcileCounts[key]}</td></tr>`).join("")}</tbody></table><p>Totals are complete. Listed records may be clipped. GBZ occupancy is on a different graph than this SV rGFA. Wave frequency coloring is not occupancy.</p>`,
                        );
                        if (reconcile?.records?.length) {
                          downloadText(`${graph.region_id}.reconcile.vcf`, reconcileVcf(graph.reference, reconcile.records));
                        }
                      }}
                    >
                      {tr("exportCut")}
                    </button>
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
                  <p className="quiet">{tr("freqBar")}</p>
                  <div className="allele-head">
                    {scene.bubbles.map((bubble) => {
                      const col = alleles?.bubble_ids?.indexOf(bubble.id) ?? -1;
                      const freq = col >= 0 && alleles?.bubble_calls ? columnFreq(alleles.bubble_calls, col) : null;
                      return (
                        <div key={bubble.id} className="allele-col">
                          {freq ? <FreqBar freq={freq} /> : null}
                          <button
                            type="button"
                            data-surface="matrix-col"
                            data-bubble={bubble.id}
                            data-dim={bubbleQueryNorm && !matchingBubbles.has(bubble.id) ? "true" : "false"}
                            aria-pressed={selectedId === bubble.id}
                            onClick={() => onSelect(bubble.id)}
                          >
                            {bubble.kind === "tip" ? tr("tipPick", { count: String(bubble.members.length) }) : tr("bubblePick", { count: String(bubble.members.length) })}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  {alleles?.bubble_calls?.length ? (
                    <div className="allele-grid" data-surface="allele-grid" tabIndex={0} aria-label={tr("matrixHapRows", { count: String(alleles.haplotype_count ?? alleles.haplotypes.length) })}>
                      {hapOrder.map((row) => {
                        const name = alleles.haplotypes[row];
                        return (
                        <div className="matrix-row" key={name} data-hap={name} data-pressed={selectedHap === name ? "true" : "false"}>
                          <button
                            type="button"
                            className="matrix-hap"
                            data-surface="matrix-hap"
                            data-hap={name}
                            aria-pressed={selectedHap === name}
                            aria-label={tr("hapSelect", { name })}
                            onClick={() => setSelectedHap((current) => (current === name ? null : name))}
                          >
                            {name}
                          </button>
                          {scene.bubbles.map((bubble) => {
                            const col = alleles.bubble_ids?.indexOf(bubble.id) ?? -1;
                            const observedCode = col >= 0 ? alleles.bubble_calls?.[row]?.[col] ?? "." : "u";
                            const predictedCode = col >= 0 ? humanM2?.bubble_predicted[row]?.[col] : undefined;
                            const masked = col >= 0 ? humanM2?.masked_bubble?.[row]?.[col] === "1" : false;
                            const showPredicted = state.colorMode === "impute" && masked && Boolean(predictedCode);
                            const code = showPredicted && predictedCode ? predictedCode : observedCode;
                            const observed = callIsObserved(observedCode);
                            const conf = col >= 0 ? humanM2?.bubble_confidence?.[row]?.[col] : undefined;
                            const label = code === "u" ? tr("matrixCellUnmapped") : showPredicted ? (conf != null ? tr("matrixCellPredictedConf", { allele: code, conf: fmtScore(conf) }) : tr("matrixCellPredicted", { allele: code })) : observed ? tr("matrixCellObserved", { allele: code }) : tr("matrixCellUnknown");
                            return (
                              <button
                                key={`${name}-${bubble.id}`}
                                type="button"
                                data-surface="matrix-cell"
                                data-bubble={bubble.id}
                                data-call={code}
                                data-observed={observed ? "true" : "false"}
                                data-predicted={showPredicted ? "true" : "false"}
                                data-confidence={showPredicted && conf != null ? String(conf) : undefined}
                                aria-label={`${name} ${label}`}
                                aria-pressed={selectedId === bubble.id}
                                onClick={() => onSelect(bubble.id)}
                              />
                            );
                          })}
                        </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p>{tr("noRows")}</p>
                  )}
                  <label className="cluster-toggle">
                    <input type="checkbox" checked={clusterOn} onChange={(event) => setClusterOn(event.target.checked)} data-surface="cluster" />
                    {tr("clusterHaps")}
                  </label>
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
                    {hapA ?? tr("noneChosen")}
                    <span> · </span>
                    {tr("hapB")}
                    <span> · </span>
                    {hapB ?? tr("noneChosen")}
                  </p>
                  <button
                    type="button"
                    className="btn"
                    data-surface="compare-add"
                    disabled={!selectedHap || Boolean(hapA && hapB)}
                    onClick={() => {
                      if (!selectedHap) return;
                      if (!hapA) setHapA(selectedHap);
                      else if (!hapB && selectedHap !== hapA) setHapB(selectedHap);
                    }}
                  >
                    {tr("addCompare")}
                  </button>
                  <p className="quiet">{tr("compareEmpty")}</p>
                  {hapA && hapB ? (
                    <>
                      <p>{tr("compareWave")}</p>
                      <p>{tr("compareDiff", { count: String(compareRows.length) })}</p>
                      <div className="bubble-list">
                        {compareRows.slice(0, 40).map((row) => (
                          <button
                            key={row.id}
                            type="button"
                            data-surface="compare-diff"
                            data-bubble={row.id}
                            aria-pressed={selectedId === row.id}
                            onClick={() => onSelect(row.id)}
                          >
                            {row.id} · {row.a}/{row.b}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          if (!graph) return;
                          downloadText(`${graph.region_id}.${hapA}-${hapB}.compare.bed`, compareBed(graph.reference, compareRows, scene.bubbles));
                          downloadText(`${graph.region_id}.${hapA}-${hapB}.compare.vcf`, compareVcf(graph.reference, compareRows, scene.bubbles));
                        }}
                      >
                        {tr("compareBed")}
                      </button>
                    </>
                  ) : null}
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
              {panel === "occupancy" ? (
                <>
                  <p>{tr("gbzOccupancyLead")}</p>
                  {gbz?.occupancy?.status === "compared" ? (
                    <>
                      <OccupancyBar
                        counts={{
                          core: gbz.occupancy.core ?? 0,
                          shell: gbz.occupancy.shell ?? 0,
                          cloud: gbz.occupancy.cloud ?? 0,
                          unassigned: gbz.occupancy.unassigned ?? 0,
                        }}
                        labels={{
                          core: tr("occCore"),
                          shell: tr("occShell"),
                          cloud: tr("occCloud"),
                          unassigned: tr("occUnassigned"),
                        }}
                        caption={tr("gbzOccupancyBar")}
                      />
                      <p data-surface="gbz-occupancy-panel">
                        {tr("gbzOccupancy", {
                          core: String(gbz.occupancy.core ?? 0),
                          shell: String(gbz.occupancy.shell ?? 0),
                          cloud: String(gbz.occupancy.cloud ?? 0),
                          unassigned: String(gbz.occupancy.unassigned ?? 0),
                          haplotypes: String(gbz.occupancy.n_haplotypes ?? gbz.haplotype_sum ?? 0),
                        })}
                      </p>
                    </>
                  ) : (
                    <p data-surface="gbz-occupancy-missing">{tr("gbzOccupancyMissing")}</p>
                  )}
                  {gbz?.haplotype_trace?.status === "incomplete" ? (
                    <p data-surface="gbz-trace-incomplete">
                      {tr("gbzTraceIncomplete", {
                        sum: grouped(gbz.haplotype_trace.haplotype_sum ?? 0),
                        cohort: grouped(gbz.haplotype_trace.cohort_max ?? 0),
                      })}
                    </p>
                  ) : gbz?.haplotype_trace?.haplotype_sum ? (
                    <p data-surface="gbz-trace">
                      {tr("gbzTraceCompared", {
                        sum: grouped(gbz.haplotype_trace.haplotype_sum ?? gbz.haplotype_sum ?? 0),
                        cohort: grouped(gbz.haplotype_trace.cohort_max ?? 0),
                      })}
                    </p>
                  ) : null}
                  {gbz?.sample_map?.status === "compared" ? (
                    <p data-surface="gbz-samples">{tr("gbzSamplesFound", { n: grouped(gbz.sample_map.n ?? 0) })}</p>
                  ) : gbzRoster?.status === "compared" ? (
                    <p data-surface="gbz-samples-roster">{tr("gbzSamplesRoster", { n: grouped(gbzRoster.n ?? 0) })}</p>
                  ) : (
                    <p data-surface="gbz-samples-missing">{tr("gbzSamplesMissing")}</p>
                  )}
                  {giab?.status === "compared" && region && giab.windows?.[region.id] ? (
                    <p data-surface="giab-highconf">
                      {tr("giabHighconf", {
                        overlap: grouped(giab.windows[region.id].overlap_bp ?? 0),
                        window: grouped(giab.windows[region.id].window_bp ?? 0),
                        inBed: grouped((giab.m1?.by_window?.[region.id] ?? giab.m1)?.n_in ?? 0),
                        outBed: grouped((giab.m1?.by_window?.[region.id] ?? giab.m1)?.n_out ?? 0),
                        pos: grouped((giab.m1?.by_window?.[region.id] ?? giab.m1)?.n_pos_in ?? 0),
                        neg: grouped((giab.m1?.by_window?.[region.id] ?? giab.m1)?.n_neg_in ?? 0),
                      })}
                    </p>
                  ) : (
                    <p data-surface="giab-highconf-missing">{tr("giabHighconfMissing")}</p>
                  )}
                  <p className="quiet">{tr("noWalks", { count: String(graph?.path_count ?? 0) })}</p>
                </>
              ) : null}
              {panel === "literature" ? <ReproduceList items={reproduce} regionId={region?.id ?? null} /> : null}
              {panel === "reconcile" ? (
                <>
                  <p>{tr("reconcileStatus", { status: reconcile?.status ?? "not_compared" })}</p>
                  <p className="quiet">{reconcile?.status === "compared" ? tr("reconcileLead") : tr("reconcileNone")}</p>
                  <p data-surface="eval-rates">
                    {tr("evalRates", {
                      match: grouped(reconcileCounts.match),
                      graph_only: grouped(reconcileCounts.graph_only),
                      linear_only: grouped(reconcileCounts.linear_only),
                      allele_mismatch: grouped(reconcileCounts.allele_mismatch),
                      incomparable: grouped(reconcileCounts.incomparable),
                    })}
                  </p>
                  <p className="quiet">{tr("strataWindow")}</p>
                  <CountBar counts={reconcileCounts} caption={tr("strataComplete")} />
                  <TwoByTwo counts={reconcileCounts} tr={tr} />
                  {typeof reconcile?.n_records === "number" ? (
                    <p className="quiet">
                      {tr("strataClipped", {
                        listed: grouped(reconcile.records_listed ?? reconcile.records.length),
                        n: grouped(reconcile.n_records),
                        clipped: grouped(reconcile.records_clipped ?? Math.max(0, reconcile.n_records - reconcile.records.length)),
                      })}
                    </p>
                  ) : null}
                  {strata ? (
                    <>
                      <p className="quiet">{tr("strataLead")}</p>
                      <CountBar counts={windowTotals(strata, undefined)} caption={tr("strataPooledBar")} />
                      <p className="quiet">
                        {tr("strataKind", {
                          snp: grouped(sumKind(strata.by_kind.snp)),
                          indel: grouped(sumKind(strata.by_kind.indel)),
                        })}
                      </p>
                      {region?.id && strata.by_window[region.id]?.m1 ? (
                        <p className="quiet">
                          {tr("strataM1", {
                            pos: grouped(strata.by_window[region.id].m1!.n_pos),
                            neg: grouped(strata.by_window[region.id].m1!.n_neg),
                            n: grouped(strata.by_window[region.id].m1!.n),
                          })}
                        </p>
                      ) : null}
                      {strata.by_size ? <SizeTable sizes={strata.by_window[region?.id ?? ""]?.by_size ?? strata.by_size} caption={tr("strataSize")} tr={tr} /> : null}
                    </>
                  ) : null}
                  {reconcileCounts.match === 0 ? <p className="quiet" data-surface="eval-match-zero">{tr("evalMatchZero")}</p> : null}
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
                        <span> · {grouped(reconcileCounts[category])}</span>
                      </button>
                    ))}
                  </div>
                  {reconcileCat && reconcileRows.length === 0 ? <p>{tr("reconcileSites")}</p> : null}
                  {reconcileCat && shownReconcile.length > 0 ? (
                    <div className="bubble-list">
                      {shownReconcile.map((row, index) => (
                        <button
                          key={`${row.strain ?? ""}-${row.pos}-${row.ref}-${row.alt}-${index}`}
                          type="button"
                          data-surface="reconcile-site"
                          onClick={() => {
                            if (row.pos == null || !graph) return;
                            setWindowRange(focusPos(graph, row.pos));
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
              {panel === "models" ? (
                <>
                  <p>{models?.gates.m1_train ? tr("modelM1GateOpen") : tr("modelM1Gate")}</p>
                  <p>{models?.gates.m2_train ? tr("modelM2GateOpen") : tr("modelM2Gate")}</p>
                  <p>{models?.gates.ecoli_coverage_train ? tr("modelCoverageGate") : tr("modelCoverageGateClosed")}</p>
                  <p>{models?.gates.coverage_m1_train ? tr("modelHumanCoverageOpen") : tr("modelHumanCoverageClosed")}</p>
                  <p className="quiet">{tr("modelGatesNote")}</p>
                  <p className="quiet">{tr("modelHumanM1Freq")}</p>
                  <p data-surface="eval-rates">
                    {tr("evalRates", {
                      match: grouped(reconcileCounts.match),
                      graph_only: grouped(reconcileCounts.graph_only),
                      linear_only: grouped(reconcileCounts.linear_only),
                      allele_mismatch: grouped(reconcileCounts.allele_mismatch),
                      incomparable: grouped(reconcileCounts.incomparable),
                    })}
                  </p>
                  <TwoByTwo counts={strata ? windowTotals(strata, undefined) : reconcileCounts} tr={tr} />
                  {reconcileCounts.match === 0 ? <p className="quiet">{tr("evalMatchZero")}</p> : null}
                  {matched?.gbdt != null || matched?.n_pos != null ? (
                    <p className="quiet" data-surface="human-m1-matched">
                      {tr("modelHumanM1Matched", {
                        cut: matched.cut ?? "0.05",
                        gbdt: fmtScore(matched.gbdt),
                        base: fmtScore(matched.type_snp),
                        delta: fmtScore(matched.delta),
                        lo: fmtScore(matched.lo),
                        hi: fmtScore(matched.hi),
                        pos: grouped(matched.n_pos ?? 0),
                        neg: grouped(matched.n_neg ?? 0),
                        bedPos: grouped(matched.in_bed_n_pos ?? 0),
                        bedNeg: grouped(matched.in_bed_n_neg ?? 0),
                        wModel: fmtScore(matched.weighted_minus_freq),
                        wBase: fmtScore(matched.weighted_type_snp),
                        gate: matched.gate ?? "closed",
                      })}
                    </p>
                  ) : null}
                  {hg002?.n != null || hg002?.n_pos != null ? (
                    <>
                      <p className="quiet" data-surface="human-m1-hg002">
                        {tr("modelHumanHg002M1", {
                          ad: fmtScore(hg002.ad ?? hg002.gbdt),
                          base: fmtScore(hg002.type_snp),
                          delta: fmtScore(hg002.delta),
                          lo: fmtScore(hg002.lo),
                          hi: fmtScore(hg002.hi),
                          dOnly: fmtScore(hg002.d_only),
                          aOnly: fmtScore(hg002.a_only),
                          dDelta: fmtScore(hg002.d_vs_a),
                          dLo: fmtScore(hg002.d_vs_a_lo),
                          dHi: fmtScore(hg002.d_vs_a_hi),
                          pos: grouped(hg002.n_pos ?? 0),
                          neg: grouped(hg002.n_neg ?? 0),
                          gate: hg002.gate ?? "closed",
                        })}
                      </p>
                      {hg002Expand?.pilot_mb != null ? (
                        <p className="quiet" data-surface="human-m1-hg002-expand">
                          {tr("modelHumanHg002Expand", {
                            pilotMb: String(hg002Expand.pilot_mb),
                            pos: grouped(hg002Expand.n_pos ?? 0),
                            neg: grouped(hg002Expand.n_neg ?? 0),
                            perMb: String(hg002Expand.pos_per_mb ?? ""),
                            extrap: String(hg002Expand.extrapolated_pos_60mb ?? ""),
                            status: hg002Expand.stop ? tr("modelHumanHg002ExpandStop") : tr("modelHumanHg002ExpandContinue"),
                          })}
                        </p>
                      ) : null}
                      <p className="quiet">{tr("modelHumanHg002Caveat")}</p>
                    </>
                  ) : null}
                  {hg002V2?.n != null || hg002V2?.n_pos != null ? (
                    <>
                      <p className="quiet" data-surface="human-m1-hg002-v2">
                        {tr("modelHumanHg002V2", {
                          ad: fmtScore(hg002V2.ad),
                          baseName: hg002V2.best_baseline ?? "type_snp",
                          base: fmtScore(hg002V2.best_baseline_auroc),
                          delta: fmtScore(hg002V2.delta),
                          lo: fmtScore(hg002V2.lo),
                          hi: fmtScore(hg002V2.hi),
                          pos: grouped(hg002V2.n_pos ?? 0),
                          neg: grouped(hg002V2.n_neg ?? 0),
                          gate: hg002V2.gate ?? "closed",
                          deployed: hg002V2.deployed ?? "type_snp",
                        })}
                      </p>
                      <p className="quiet" data-surface="human-m1-hg002-indel">
                        {tr("modelHumanHg002Indel", {
                          auc: fmtScore(hg002V2.indel_gbdt),
                          baseName: hg002V2.indel_best_baseline ?? "—",
                          base: fmtScore(hg002V2.indel_best_baseline_auroc),
                          pos: grouped(hg002V2.indel_n_pos ?? 0),
                          neg: grouped(hg002V2.indel_n_neg ?? 0),
                          deployed: hg002V2.deployed_indel ?? "none",
                        })}
                      </p>
                      <p className="quiet" data-surface="human-m1-hg002-snv">
                        {tr("modelHumanHg002Snv", {
                          auc: fmtScore(hg002V2.snv_gbdt),
                          baseName: hg002V2.snv_best_baseline ?? "—",
                          base: fmtScore(hg002V2.snv_best_baseline_auroc),
                          pos: grouped(hg002V2.snv_n_pos ?? 0),
                          neg: grouped(hg002V2.snv_n_neg ?? 0),
                          deployed: hg002V2.deployed_snv ?? "none",
                        })}
                      </p>
                    </>
                  ) : null}
                  {models?.metrics?.human_m1?.pooled ? (
                    <>
                      <p className="quiet">
                        {tr("modelHumanM1", {
                          method: models.metrics.human_m1.deployed ?? "type_snp",
                          auroc: fmtScore(models.metrics.human_m1.pooled[models.metrics.human_m1.deployed ?? "type_snp"]?.auroc),
                          base: fmtScore(models.metrics.human_m1.pooled.type_snp?.auroc),
                          n: grouped(models.metrics.human_m1.n ?? 0),
                        })}
                      </p>
                      {Object.entries(models.metrics.human_m1.pooled).map(([name, row]) => (
                        <ScoreRow key={name} label={name} value={row.auroc} />
                      ))}
                    </>
                  ) : null}
                  {models?.metrics?.human_m2?.site_block ? (
                    <>
                      <p className="quiet">{tr("modelHumanLead", { method: models.metrics.human_m2.deployed ?? "nn" })}</p>
                      {(["majority", "nn", "li_stephens", "nn_ls", "gru", "attention", "hybrid", "attention_v2"] as const).map((name) => {
                        const row = models.metrics?.human_m2?.site_block?.[name];
                        if (!row || row.accuracy_mean == null) return null;
                        return (
                          <div key={name}>
                            <p className="quiet">
                              {tr("modelHumanM2", {
                                name,
                                acc: fmtScore(row.accuracy_mean),
                                maj: fmtScore(models.metrics?.human_m2?.site_block?.majority?.accuracy_mean),
                              })}
                            </p>
                            <ScoreRow label={name} value={row.accuracy_mean} />
                          </div>
                        );
                      })}
                      {models.metrics?.human_m2?.site_block?.nn_ls ? (
                        <p className="quiet">
                          {tr("modelHumanMix", {
                            acc: fmtScore(models.metrics.human_m2.site_block.nn_ls.accuracy_mean),
                          })}
                        </p>
                      ) : null}
                      {(["rare", "mid", "common"] as const).map((bin) => {
                        const row = models.metrics?.human_m2?.site_block?.nn?.bins?.[bin];
                        if (!row || row.mean == null) return null;
                        return (
                          <div key={bin}>
                            <p className="quiet">
                              {tr("modelHumanBin", {
                                bin,
                                acc: fmtScore(row.mean),
                                n: grouped(row.n_scored ?? row.n ?? 0),
                              })}
                            </p>
                            <ScoreRow label={bin} value={row.mean} />
                          </div>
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
                      {["1", "3", "5"].map((k) => {
                        const drop = models.metrics?.human_m2?.leakage?.by_k?.[k]?.nn?.accuracy_drop;
                        if (drop == null) return null;
                        return (
                          <p key={k} className="quiet">
                            {tr("modelHumanLeak", { k, drop: fmtScore(drop) })}
                          </p>
                        );
                      })}
                      {["1", "3", "5"].map((k) => {
                        const drop =
                          attentionMasks?.leakage?.[k]?.attention_drop ??
                          models.metrics?.human_m2?.leakage?.by_k?.[k]?.attention?.accuracy_drop;
                        if (drop == null) return null;
                        return (
                          <p key={`att-${k}`} className="quiet" data-surface="human-attention-leak">
                            {tr("modelHumanLeakAtt", { k, drop: fmtScore(drop) })}
                          </p>
                        );
                      })}
                      {attention?.attention != null ? (
                        <p className="quiet" data-surface="human-attention">
                          {tr(attention.beats_nn_and_majority ? "modelAttentionDeployed" : "modelAttentionHeld", {
                            acc: fmtScore(attention.attention),
                            nn: fmtScore(attention.nn),
                            maj: fmtScore(attention.majority),
                            tau: String(attention.tau ?? "—"),
                          })}
                        </p>
                      ) : null}
                      {hybrid?.hybrid != null ? (
                        <>
                          <p className="quiet" data-surface="human-m2-hybrid">
                            {tr("modelHumanM2Hybrid", {
                              hybrid: fmtScore(hybrid.hybrid),
                              att: fmtScore(hybrid.attention),
                              nn: fmtScore(hybrid.nn),
                              maj: fmtScore(hybrid.majority),
                              thr: String(hybrid.threshold ?? "—"),
                              dAtt: fmtScore(hybrid.paired_vs_attention?.mean),
                              dAttLo: fmtScore(hybrid.paired_vs_attention?.ci?.[0]),
                              dAttHi: fmtScore(hybrid.paired_vs_attention?.ci?.[1]),
                              dNn: fmtScore(hybrid.paired_vs_nn?.mean),
                              dNnLo: fmtScore(hybrid.paired_vs_nn?.ci?.[0]),
                              dNnHi: fmtScore(hybrid.paired_vs_nn?.ci?.[1]),
                              decision: tr(
                                hybrid.deployed_on_figure === "hybrid"
                                  ? "modelHumanM2HybridDeployed"
                                  : "modelHumanM2HybridHeld",
                              ),
                            })}
                          </p>
                          {(["rare", "mid", "common"] as const).map((bin) => {
                            const row = hybrid.bins?.[bin];
                            if (!row || row.hybrid == null) return null;
                            return (
                              <p key={bin} className="quiet" data-surface="human-m2-hybrid-bin" data-bin={bin}>
                                {tr("modelHumanM2HybridBin", {
                                  bin,
                                  hybrid: fmtScore(row.hybrid),
                                  att: fmtScore(row.attention),
                                  nn: fmtScore(row.nn),
                                  n: grouped(row.n_scored ?? 0),
                                })}
                              </p>
                            );
                          })}
                        </>
                      ) : null}
                      {attentionV2?.attention_v2 != null ? (
                        <p className="quiet" data-surface="human-m2-attention-v2">
                          {tr("modelHumanM2AttV2", {
                            v2: fmtScore(attentionV2.attention_v2),
                            att: fmtScore(attentionV2.attention),
                            nn: fmtScore(attentionV2.nn),
                            tau: String(attentionV2.tau ?? "—"),
                            beta: String(attentionV2.beta ?? "—"),
                            k: String(attentionV2.k ?? "—"),
                            m: String(attentionV2.m ?? "—"),
                            dAtt: fmtScore(attentionV2.paired_vs_attention?.mean),
                            dAttLo: fmtScore(attentionV2.paired_vs_attention?.ci?.[0]),
                            dAttHi: fmtScore(attentionV2.paired_vs_attention?.ci?.[1]),
                            dNn: fmtScore(attentionV2.paired_vs_nn?.mean),
                            dNnLo: fmtScore(attentionV2.paired_vs_nn?.ci?.[0]),
                            dNnHi: fmtScore(attentionV2.paired_vs_nn?.ci?.[1]),
                            rareV2: fmtScore(attentionV2.bins?.rare?.attention_v2),
                            rareAtt: fmtScore(attentionV2.bins?.rare?.attention),
                            rareNn: fmtScore(attentionV2.bins?.rare?.nn),
                            midV2: fmtScore(attentionV2.bins?.mid?.attention_v2),
                            commonV2: fmtScore(attentionV2.bins?.common?.attention_v2),
                            decision: tr(
                              attentionV2.deployed_on_figure === "attention_v2"
                                ? "modelHumanM2AttV2Deployed"
                                : "modelHumanM2AttV2Held",
                            ),
                          })}
                        </p>
                      ) : null}
                      {m2Audit?.rare_attention?.mean != null ? (
                        <p className="quiet" data-surface="human-m2-rare">
                          {tr("modelHumanM2RareBin", {
                            window: "pooled",
                            att: fmtScore(m2Audit.rare_attention.mean),
                            nn: fmtScore(m2Audit.rare_nn?.mean),
                            maj: fmtScore(models.metrics?.human_m2?.site_block?.majority?.bins?.rare?.mean),
                            n: grouped(m2Audit.rare_attention.n_scored ?? 0),
                          })}
                        </p>
                      ) : null}
                      {m2Audit?.mean_conf != null ? (
                        <p className="quiet" data-surface="human-m2-conf">
                          {tr("modelHumanM2Conf", {
                            conf: fmtScore(m2Audit.mean_conf),
                            acc: fmtScore(m2Audit.conf_accuracy),
                            thr: "0.9",
                            thrAcc: fmtScore(m2Audit.conf_thr_0_9_acc),
                            n: grouped(m2Audit.conf_thr_0_9_n ?? m2Audit.conf_n ?? 0),
                          })}
                        </p>
                      ) : null}
                      {m2Audit?.n_flagged_pairs != null ? (
                        <p className="quiet" data-surface="human-m2-related">
                          {tr("modelHumanM2Related", {
                            pairs: grouped(m2Audit.n_flagged_pairs),
                            split: grouped(m2Audit.n_split_across_folds ?? 0),
                            att: fmtScore(m2Audit.constrained_attention),
                            nn: fmtScore(m2Audit.constrained_nn),
                          })}
                        </p>
                      ) : null}
                      {(["random:0.05", "random:0.20", "random:0.50", "contiguous:0.20"] as const).map((mask) => {
                        const row = attentionMasks?.masks?.[mask];
                        if (!row || row.attention == null) return null;
                        return (
                          <p key={mask} className="quiet" data-surface="human-attention-mask" data-mask={mask}>
                            {tr("modelHumanAttMask", {
                              mask,
                              att: fmtScore(row.attention),
                              nn: fmtScore(row.nn),
                              maj: fmtScore(row.majority),
                            })}
                          </p>
                        );
                      })}
                    </>
                  ) : null}
                  {models?.metrics?.m1 ? (
                    <>
                      <p className="quiet">{tr("modelEcoliLead")}</p>
                      {withinType ? (
                        <p className="quiet" data-surface="ecoli-within-type">
                          {tr("modelEcoliWithinType", {
                            ins: fmtScore(withinType.ins),
                            del: fmtScore(withinType.del),
                            sub: fmtScore(withinType.sub),
                            typeIns: fmtScore(withinType.ins_type_only),
                            typeDel: fmtScore(withinType.del_type_only),
                            typeSub: fmtScore(withinType.sub_type_only),
                            nontype: fmtScore(withinType.nontype),
                            maj: fmtScore(withinType.majority),
                            note: tr(withinType.signal_survives ? "modelEcoliWithinYes" : "modelEcoliWithinNo"),
                          })}
                        </p>
                      ) : null}
                      {typeof models.metrics.m1_audit_auroc?.type_only === "number" ? (
                        <p className="quiet">
                          {tr("modelEcoliType", { auc: fmtScore(models.metrics.m1_audit_auroc.type_only) })}
                        </p>
                      ) : (
                        <p className="quiet">{tr("modelUnscored")}</p>
                      )}
                      {models.metrics.m1_repeat?.in_repeat || models.metrics.m1_repeat?.not_repeat ? (
                        <p className="quiet">
                          {tr("modelEcoliRepeat", {
                            inAuc: fmtScore(models.metrics.m1_repeat.in_repeat?.auroc),
                            inN: grouped(models.metrics.m1_repeat.in_repeat?.n ?? 0),
                            outAuc: fmtScore(models.metrics.m1_repeat.not_repeat?.auroc),
                            outN: grouped(models.metrics.m1_repeat.not_repeat?.n ?? 0),
                          })}
                        </p>
                      ) : null}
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
                        <>
                          <p className="quiet">
                            {tr("modelEcoliGeneBlock", {
                              mlp: fmtScore(models.metrics.m2_gene_block.mlp.accuracy_mean),
                              maj: fmtScore(models.metrics.m2_gene_block.majority?.accuracy_mean),
                              nonCore: fmtScore(models.metrics.m2_gene_block.non_core?.mlp?.mean),
                            })}
                          </p>
                          <ScoreRow label="mlp" value={models.metrics.m2_gene_block.mlp.accuracy_mean} />
                          <ScoreRow label="majority" value={models.metrics.m2_gene_block.majority?.accuracy_mean} />
                        </>
                      ) : null}
                      {models.metrics.ecoli_coverage?.pooled ? (
                        <>
                          <p className="quiet" data-surface="ecoli-coverage">
                            {tr("modelEcoliCoverage", {
                              gbdt: fmtScore(models.metrics.ecoli_coverage.pooled.gbdt?.auroc),
                              repeat: fmtScore(models.metrics.ecoli_coverage.pooled.repeat?.auroc),
                              maj: fmtScore(models.metrics.ecoli_coverage.pooled.majority?.auroc),
                              pos: grouped(models.metrics.ecoli_coverage.n_pos ?? 0),
                              neg: grouped(models.metrics.ecoli_coverage.n_neg ?? 0),
                            })}
                          </p>
                          <ScoreRow label="coverage-gbdt" value={models.metrics.ecoli_coverage.pooled.gbdt?.auroc} />
                          <ScoreRow label="coverage-repeat" value={models.metrics.ecoli_coverage.pooled.repeat?.auroc} />
                        </>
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
                        <div key={name}>
                          <p>
                            {tr("modelEcoliM1", {
                              name,
                              auroc: fmtScore(row.auroc),
                              auprc: fmtScore(row.auprc),
                            })}
                          </p>
                          <ScoreRow label={name} value={row.auroc} />
                        </div>
                      ))}
                      {models.metrics.m1.gbdt?.calibration?.length ? (
                        <>
                          <p className="quiet">{tr("calibLead")}</p>
                          <CalibPlot bins={models.metrics.m1.gbdt.calibration} />
                        </>
                      ) : null}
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

function sumKind(row: Record<string, number>) {
  return Object.values(row).reduce((sum, n) => sum + n, 0);
}

function windowTotals(strata: ReconcileStrata, regionId: string | undefined): Record<ReconcileCategory, number> {
  const totals = (regionId && strata.by_window[regionId]?.totals) || strata.pooled;
  return {
    match: totals.match ?? 0,
    graph_only: totals.graph_only ?? 0,
    linear_only: totals.linear_only ?? 0,
    allele_mismatch: totals.allele_mismatch ?? 0,
    incomparable: totals.incomparable ?? 0,
  };
}

function sumCounts(counts: Record<ReconcileCategory, number>) {
  return RECONCILE_CATEGORIES.reduce((sum, key) => sum + (counts[key] ?? 0), 0);
}

const OCCUPANCY_KEYS = ["core", "shell", "cloud", "unassigned"] as const;
const OCCUPANCY_TINTS: Record<(typeof OCCUPANCY_KEYS)[number], string> = {
  core: "#1e3a5f",
  shell: "#e39a56",
  cloud: "#f3e2d2",
  unassigned: "#6e6e6e",
};

function OccupancyBar({
  counts,
  labels,
  caption,
}: {
  counts: Record<(typeof OCCUPANCY_KEYS)[number], number>;
  labels: Record<(typeof OCCUPANCY_KEYS)[number], string>;
  caption: string;
}) {
  const total = Math.max(1, OCCUPANCY_KEYS.reduce((sum, key) => sum + (counts[key] ?? 0), 0));
  return (
    <div className="count-bar occupancy-bar" data-surface="occupancy-bar" aria-label={caption}>
      <p className="quiet">{caption}</p>
      <div className="ecoli-track">
        {OCCUPANCY_KEYS.map((key) => (
          <i key={key} className={`ecoli-${key}`} style={{ width: `${((counts[key] ?? 0) / total) * 100}%`, background: OCCUPANCY_TINTS[key] }} />
        ))}
      </div>
      <p>
        {OCCUPANCY_KEYS.map((key, index) => (
          <span key={key}>
            {index > 0 ? " · " : null}
            {labels[key]} {grouped(counts[key] ?? 0)}
          </span>
        ))}
      </p>
    </div>
  );
}

function CountBar({ counts, caption }: { counts: Record<ReconcileCategory, number>; caption?: string }) {
  const total = Math.max(1, sumCounts(counts));
  return (
    <div className="count-bar" aria-label={caption}>
      {caption ? <p className="quiet">{caption}</p> : null}
      <div className="ecoli-track">
        {RECONCILE_CATEGORIES.map((key) => (
          <i key={key} style={{ width: `${((counts[key] ?? 0) / total) * 100}%`, background: RECONCILE_TINTS[key] }} />
        ))}
      </div>
      <p>
        {RECONCILE_CATEGORIES.map((key, index) => (
          <span key={key}>
            {index > 0 ? " · " : null}
            {key} {grouped(counts[key] ?? 0)}
          </span>
        ))}
      </p>
    </div>
  );
}

function TwoByTwo({
  counts,
  tr,
}: {
  counts: Record<ReconcileCategory, number>;
  tr: (key: MessageKey, vars?: Record<string, string>) => string;
}) {
  const both = (counts.match ?? 0) + (counts.allele_mismatch ?? 0);
  const cells = [
    { key: "both", n: both, tint: RECONCILE_TINTS.match, label: tr("twoBoth") },
    { key: "graph", n: counts.graph_only ?? 0, tint: RECONCILE_TINTS.graph_only, label: tr("twoGraph") },
    { key: "linear", n: counts.linear_only ?? 0, tint: RECONCILE_TINTS.linear_only, label: tr("twoLinear") },
    { key: "none", n: counts.incomparable ?? 0, tint: RECONCILE_TINTS.incomparable, label: tr("twoNone") },
  ];
  return (
    <div className="two-by-two" aria-label={tr("twoByTwo")}>
      <p className="quiet">{tr("twoByTwo")}</p>
      <div className="two-by-two-grid">
        {cells.map((cell) => (
          <div key={cell.key} style={{ borderColor: cell.tint }}>
            <span>{cell.label}</span>
            <b className="mono">{grouped(cell.n)}</b>
          </div>
        ))}
      </div>
      <p className="quiet">
        match {grouped(counts.match ?? 0)} · allele_mismatch {grouped(counts.allele_mismatch ?? 0)}
      </p>
    </div>
  );
}

function SizeTable({
  sizes,
  caption,
  tr,
}: {
  sizes: Record<string, Record<string, number>>;
  caption: string;
  tr: (key: MessageKey, vars?: Record<string, string>) => string;
}) {
  return (
    <table className="count-table">
      <caption>{caption}</caption>
      <tbody>
        {Object.entries(sizes).map(([bin, row]) => {
          const n = Object.values(row).reduce((sum, value) => sum + value, 0);
          return (
            <tr key={bin}>
              <td>{tr("sizeBin", { bin })}</td>
              <td className="mono">{grouped(n)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function FreqBar({ freq }: { freq: { tally: Record<string, number>; n: number } }) {
  const total = Math.max(1, freq.n);
  const entries = Object.entries(freq.tally);
  return (
    <span className="freq-bar" aria-hidden="true">
      {entries.map(([allele, count], index) => (
        <i key={allele} style={{ width: `${(count / total) * 100}%`, background: BUBBLE_TINTS[index % BUBBLE_TINTS.length] }} />
      ))}
    </span>
  );
}

function CalibPlot({ bins }: { bins: { mean_pred: number; frac_pos: number }[] }) {
  const w = 160;
  const h = 80;
  const pad = 8;
  const x = (v: number) => pad + v * (w - 2 * pad);
  const y = (v: number) => h - pad - v * (h - 2 * pad);
  return (
    <svg className="calib-plot" viewBox={`0 0 ${w} ${h}`} role="img">
      <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="rgba(232,228,218,0.45)" />
      {bins.map((bin, index) => (
        <circle key={index} cx={x(bin.mean_pred)} cy={y(bin.frac_pos)} r={2.4} fill="var(--weft-canvas, #e39a56)" />
      ))}
    </svg>
  );
}

function focusPos(graph: ViewGraph, pos: number, pad = 20000) {
  return {
    start: Math.max(graph.start, pos - pad),
    end: Math.min(graph.end, pos + pad),
  };
}

function bubbleMajority(bubble: { start: number; end: number }, records: { category: string; pos?: number }[]): ReconcileCategory | null {
  const votes: Record<string, number> = {};
  for (const record of records) {
    if (record.pos == null) continue;
    const pos0 = record.pos - 1;
    if (bubble.start <= pos0 && pos0 < bubble.end) {
      votes[record.category] = (votes[record.category] ?? 0) + 1;
    }
  }
  const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0];
  return best && RECONCILE_CATEGORIES.includes(best as ReconcileCategory) ? (best as ReconcileCategory) : null;
}

function columnFreq(calls: string[], col: number) {
  const tally: Record<string, number> = {};
  let n = 0;
  for (const row of calls) {
    const code = row[col];
    if (!code || code === "." || code === "u") continue;
    tally[code] = (tally[code] ?? 0) + 1;
    n += 1;
  }
  return { tally, n };
}

function ScoreRow({ label, value }: { label: string; value: number | null | undefined }) {
  const pct = value == null || Number.isNaN(value) ? 0 : Math.max(0, Math.min(100, value * 100));
  return (
    <div className="score-row">
      <span>{label}</span>
      <span className="mono">{fmtScore(value)}</span>
      <span className="score-bar" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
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

const BUBBLE_TINTS = ["#e39a56", "#7aa2c4", "#c17a9a", "#8aa87a", "#c4a05a", "#6e6e6e"];
const RECONCILE_TINTS: Record<string, string> = {
  match: "#8aa87a",
  graph_only: "#e39a56",
  linear_only: "#7aa2c4",
  allele_mismatch: "#c17a9a",
  incomparable: "#6e6e6e",
};

function bubbleTints(bubbles: { members: string[] }[]) {
  const map: Record<string, string> = {};
  bubbles.forEach((bubble, index) => {
    const tint = BUBBLE_TINTS[index % BUBBLE_TINTS.length];
    for (const id of bubble.members) map[id] = tint;
  });
  return map;
}

function geneTints(genes: ReferenceGene[]) {
  const map: Record<string, string> = {};
  for (const gene of genes) {
    for (const id of gene.backbone) map[id] = "#8aa87a";
  }
  return map;
}

function reconcileTints(bubbles: { start: number; end: number; members: string[] }[], records: { category: string; pos?: number }[]) {
  const votes = new Map<string, Record<string, number>>();
  for (const record of records) {
    if (record.pos == null) continue;
    const pos0 = record.pos - 1;
    for (const bubble of bubbles) {
      if (bubble.start <= pos0 && pos0 < bubble.end) {
        for (const id of bubble.members) {
          const row = votes.get(id) ?? {};
          row[record.category] = (row[record.category] ?? 0) + 1;
          votes.set(id, row);
        }
      }
    }
  }
  const map: Record<string, string> = {};
  for (const [id, row] of votes) {
    const best = Object.entries(row).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (best && RECONCILE_TINTS[best]) map[id] = RECONCILE_TINTS[best];
  }
  return map;
}

function bubbleMatches(bubble: { id: string; start: number; end: number }, query: string, genes: ReferenceGene[] | null) {
  if (!query) return true;
  if (bubble.id.toLowerCase().includes(query) || String(bubble.start).includes(query) || String(bubble.end).includes(query)) return true;
  return geneHits(bubble, genes).some((symbol) => symbol.toLowerCase().includes(query));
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
