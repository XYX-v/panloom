import { publicUrl } from "../model/asset";
import { REGIONS } from "../model/catalog";
import { downloadBlob, RECONCILE_CATS } from "./export";
import { APP_VERSION, NOT_CLINICAL, regionCoordinates } from "./provenance";

/** Must equal GENE_PALETTE / RECONCILE_COLOR in workbench/constants.ts (checked in export.test.ts). */
export const FIGURE_GENE_COLORS = ["#e8eef6", "#c5d4e6", "#8aabc6", "#5a7aad", "#2a4a84"];
export const FIGURE_RECONCILE_COLORS: Record<string, string> = {
  match: "#1d3f66",
  graph_only: "#e5a50a",
  linear_only: "#1f8a84",
  allele_mismatch: "#b13507",
  incomparable: "#5c6573",
};

export interface FigureNode {
  id: string;
  length: number;
  so: number | null;
  x: number;
  y: number;
  backbone: boolean;
  occupancy?: number;
}

export interface FigureGraph {
  region_id: string;
  reference?: string;
  start: number;
  end: number;
  nodes: readonly FigureNode[];
  edges: readonly { from: string; to: string }[];
}

export interface FigureGene {
  symbol: string;
  start?: number;
  end?: number;
  strand?: string;
}

export interface FigureColors {
  navy: string;
  link: string;
  gold: string;
  mute: string;
  rule: string;
  bg: string;
  ink: string;
  occLow: string;
  occMid: string;
  occHigh: string;
}

const DEFAULT_COLORS: FigureColors = {
  navy: "#3a5a96",
  link: "#8aabc6",
  gold: "#c45d78",
  mute: "#3d5474",
  rule: "#dce4ee",
  bg: "#ffffff",
  ink: "#1a2f5c",
  occLow: "#e8eef6",
  occMid: "#8aabc6",
  occHigh: "#3a5a96",
};

export interface FigureInput {
  graph: FigureGraph;
  /** undefined: downloadFigure loads regions/<region>.genes.json. null: no gene annotation. */
  genes?: readonly FigureGene[] | null;
  colorMode?: string;
  tints?: Record<string, string> | null;
  risk?: Record<string, number> | null;
  paths?: readonly { id?: string; name?: string; color: string; nodes: readonly string[] }[] | null;
  colors?: Partial<FigureColors>;
  date?: string;
}

const WIDTH = 1440;
const PAD = 24;

function esc(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function originOf(node: FigureNode): number {
  return node.backbone && node.so != null ? node.so : node.x;
}

function tickStep(span: number): number {
  const raw = span / 8;
  const power = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  return [1, 2, 5, 10].map((m) => m * power).find((value) => value >= raw) ?? power * 10;
}

function occupancyColor(value: number, max: number, c: FigureColors): string {
  if (value <= 0) return c.mute;
  if (max <= 20) return value === 1 ? c.occLow : value >= 5 ? c.occHigh : c.occMid;
  const t = value / max;
  return t <= 0.15 ? c.occLow : t >= 0.7 ? c.occHigh : c.occMid;
}

/** Mirrors the fill order of the canvas: tint, risk, occupancy, length, backbone. */
function nodeFill(node: FigureNode, input: FigureInput, c: FigureColors, maxOcc: number): string {
  const tint = input.tints?.[node.id];
  if (tint) return tint;
  const score = input.risk?.[node.id];
  if (score != null) return `rgba(177, 53, 7, ${(0.12 + 0.72 * Math.max(0, Math.min(1, score))).toFixed(3)})`;
  if (input.colorMode === "occupancy" && node.occupancy != null) return occupancyColor(node.occupancy, maxOcc, c);
  if (input.colorMode === "length") {
    const t = Math.min(1, Math.log1p(node.length) / Math.log1p(40000));
    return t < 0.35 ? c.mute : t < 0.7 ? c.link : c.navy;
  }
  return node.backbone ? c.navy : c.link;
}

function legendEntries(input: FigureInput, c: FigureColors, maxOcc: number): { title: string; items: [string, string][] } {
  const mode = input.colorMode ?? "backbone";
  const base: [string, string][] = [
    [c.navy, "reference backbone"],
    [c.link, "other (branch) node"],
  ];
  if (input.risk && Object.keys(input.risk).length) {
    return { title: "Colour: per-node score 0 to 1 (darker = higher)", items: [["rgba(177,53,7,0.12)", "0"], ["rgba(177,53,7,0.84)", "1"], ...base] };
  }
  if (mode === "occupancy" && input.graph.nodes.some((node) => node.occupancy != null)) {
    const small = maxOcc <= 20;
    return {
      title: `Colour: occupancy (number of loaded walks or assemblies visiting the node; max ${maxOcc})`,
      items: [
        [c.mute, "0"],
        [c.occLow, small ? "1" : `up to 15% of max`],
        [c.occMid, small ? "2 to 4" : "15% to 70% of max"],
        [c.occHigh, small ? "5 or more" : "70% of max or more"],
      ],
    };
  }
  if (mode === "length") {
    return { title: "Colour: node length", items: [[c.mute, "under 40 bp"], [c.link, "40 bp to 1.7 kb"], [c.navy, "over 1.7 kb"]] };
  }
  if (mode === "reconcile" && input.tints) {
    return {
      title: "Colour: reconcile category of a record in the node (untinted: no record)",
      items: [...RECONCILE_CATS.map((cat): [string, string] => [FIGURE_RECONCILE_COLORS[cat.key]!, cat.en]), ...base],
    };
  }
  if (mode === "gene" && input.tints) {
    return { title: "Colour: first overlapping gene, same colour as in the gene track (colours repeat)", items: base };
  }
  if (mode === "confidence" && input.tints) {
    return { title: "Colour: bubble confidence", items: [["rgb(177,53,7)", "0"], ["rgb(29,63,102)", "1"], ...base] };
  }
  return { title: "Colour: reference backbone versus branch", items: base };
}

/** Standalone figure: title, whole loaded graph, coordinate axis, gene track, legend, footnote. */
export function figureSvg(input: FigureInput): string {
  const c = { ...DEFAULT_COLORS, ...input.colors };
  const graph = input.graph;
  const ecoli = graph.region_id === "ecoli";
  let lo = graph.start;
  let hi = graph.end;
  let minY = 0;
  let maxY = 0;
  let maxOcc = 1;
  for (const node of graph.nodes) {
    const origin = originOf(node);
    lo = Math.min(lo, origin);
    hi = Math.max(hi, origin + node.length);
    minY = Math.min(minY, node.y);
    maxY = Math.max(maxY, node.y);
    maxOcc = Math.max(maxOcc, node.occupancy ?? 0);
  }
  const sx = (WIDTH - PAD * 2 - 2) / Math.max(hi - lo, 1);
  const xOf = (bp: number) => PAD + (bp - lo) * sx;
  const sy = Math.min(28, Math.max(6, 320 / (maxY - minY + 1)));
  const barH = Math.max(4, Math.min(12, sy - 2));
  const graphTop = 92;
  const yOf = (y: number) => graphTop + (y - minY) * sy;
  const fmt = (value: number) => Number(value.toFixed(2));
  const text = (x: number, y: number, size: number, body: string, extra = "") =>
    `<text x="${fmt(x)}" y="${fmt(y)}" font-size="${size}" fill="${c.ink}"${extra}>${esc(body)}</text>`;

  const region = REGIONS.find((item) => item.id === graph.region_id);
  const title = `PanLoom ${ecoli ? "E. coli" : (region?.symbol ?? graph.region_id)} pangenome graph — ${regionCoordinates(graph.region_id)}`;
  const noOccupancy = input.colorMode === "occupancy" && !graph.nodes.some((node) => node.occupancy != null);
  const mode = `${input.colorMode ?? "backbone"}${noOccupancy ? " (no occupancy values in this graph; backbone colours used)" : ""}`;
  const parts: string[] = [
    text(PAD, 32, 20, title, ' font-weight="700"'),
    text(PAD, 54, 13, `colour mode: ${mode} · ${graph.nodes.length} nodes, ${graph.edges.length} links · PanLoom ${APP_VERSION} · exported ${input.date ?? new Date().toISOString()}`),
    text(PAD, 74, 12, "Backbone node x = reference position. Branch node x = layout position, not a coordinate. Vertical lines mark the window."),
  ];

  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const centre = (node: FigureNode) => [fmt(xOf(originOf(node) + node.length / 2)), fmt(yOf(node.y) + barH / 2)];
  const lines: string[] = [];
  for (const edge of graph.edges) {
    const from = byId.get(edge.from);
    const to = byId.get(edge.to);
    if (!from || !to) continue;
    const [x1, y1] = centre(from);
    const [x2, y2] = centre(to);
    lines.push(`M${x1} ${y1}L${x2} ${y2}`);
  }
  parts.push(`<path d="${lines.join("")}" fill="none" stroke="${c.link}" stroke-opacity="0.4"/>`);
  const onPath = (input.paths ?? []).map((path) => ({ ...path, set: new Set(path.nodes) }));
  for (const node of graph.nodes) {
    const hit = onPath.find((path) => path.set.has(node.id));
    const fill = hit ? hit.color : nodeFill(node, input, c, maxOcc);
    parts.push(`<rect x="${fmt(xOf(originOf(node)))}" y="${fmt(yOf(node.y))}" width="${fmt(Math.max(node.length * sx, 2))}" height="${fmt(barH)}" fill="${fill}"/>`);
  }

  let y = yOf(maxY) + barH + 16;
  parts.push(`<line x1="${PAD}" y1="${fmt(y)}" x2="${WIDTH - PAD}" y2="${fmt(y)}" stroke="${c.mute}"/>`);
  const step = tickStep(hi - lo);
  for (let bp = Math.ceil(lo / step) * step; bp <= hi; bp += step) {
    const x = xOf(bp);
    const label = ecoli ? `${Math.round(bp / 1000)} kb` : `${(bp / 1e6).toFixed(step < 10_000 ? 4 : 3)} Mb`;
    const anchor = x > WIDTH - 90 ? "end" : x < 90 ? "start" : "middle";
    parts.push(`<line x1="${fmt(x)}" y1="${fmt(y)}" x2="${fmt(x)}" y2="${fmt(y + 5)}" stroke="${c.mute}"/>`);
    parts.push(text(x, y + 18, 11, label, ` text-anchor="${anchor}"`));
  }
  for (const edgeBp of [graph.start, graph.end]) {
    parts.push(`<line x1="${fmt(xOf(edgeBp))}" y1="${graphTop - 6}" x2="${fmt(xOf(edgeBp))}" y2="${fmt(y)}" stroke="${c.mute}" stroke-dasharray="4 4"/>`);
  }

  y += 42;
  const genes = (input.genes ?? []).filter((gene) => gene.start != null && gene.end != null && gene.end >= lo && gene.start <= hi);
  const geneIndex = new Map((input.genes ?? []).map((gene, index) => [gene, index]));
  parts.push(text(PAD, y, 13, genes.length ? `Genes (GENCODE v47, GRCh38), ${genes.length} shown` : "Genes: no gene annotation loaded for this graph", ' font-weight="700"'));
  y += 10;
  const laneEnd: number[] = [];
  for (const gene of [...genes].sort((a, b) => a.start! - b.start!)) {
    const label = gene.strand ? `${gene.symbol} (${gene.strand})` : gene.symbol;
    const labelW = label.length * 6.6 + 8;
    const x0 = xOf(Math.max(gene.start!, lo));
    const width = Math.max(xOf(Math.min(gene.end!, hi)) - x0, 2);
    const textX = Math.min(x0, WIDTH - PAD - labelW);
    let lane = laneEnd.findIndex((end) => end <= textX);
    if (lane < 0) lane = laneEnd.length;
    laneEnd[lane] = Math.max(x0 + width, textX + labelW);
    const top = y + lane * 26;
    const fill = input.colorMode === "gene" ? FIGURE_GENE_COLORS[geneIndex.get(gene)! % FIGURE_GENE_COLORS.length]! : c.occMid;
    parts.push(`<rect x="${fmt(x0)}" y="${fmt(top)}" width="${fmt(width)}" height="9" fill="${fill}" stroke="${c.ink}" stroke-width="0.5"/>`);
    parts.push(text(textX, top + 20, 11, label));
  }
  y += laneEnd.length * 26 + 24;

  const legend = legendEntries(input, c, maxOcc);
  const items: [string, string][] = [
    ...legend.items,
    ...onPath.map((path): [string, string] => [path.color, `selected walk ${path.name ?? path.id ?? ""}`]),
  ];
  parts.push(text(PAD, y, 13, legend.title, ' font-weight="700"'));
  y += 14;
  let x = PAD;
  for (const [color, label] of items) {
    const w = 22 + label.length * 7 + 20;
    if (x + w > WIDTH - PAD) {
      x = PAD;
      y += 20;
    }
    parts.push(`<rect x="${x}" y="${fmt(y)}" width="14" height="12" fill="${color}" stroke="${c.ink}" stroke-width="0.5"/>`);
    parts.push(text(x + 20, y + 11, 12, label));
    x += w;
  }
  y += 40;
  parts.push(text(PAD, y, 12, `${NOT_CLINICAL} Data: PanLoom published JSON for region ${graph.region_id}.`, ' font-weight="700"'));
  const height = Math.ceil(y + 16);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="Segoe UI, Arial, sans-serif">`,
    `<rect width="${WIDTH}" height="${height}" fill="${c.bg}"/>`,
    ...parts,
    "</svg>",
    "",
  ].join("\n");
}

export async function figurePng(svg: string, scale = 2): Promise<Blob> {
  const size = svg.match(/width="(\d+)" height="(\d+)"/);
  const width = Number(size?.[1] ?? WIDTH);
  const height = Number(size?.[2] ?? 600);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((out) => (out ? resolve(out) : reject(new Error("png"))), "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function loadGenes(region: string): Promise<FigureGene[] | null> {
  if (region === "ecoli") return null;
  try {
    const response = await fetch(publicUrl(`regions/${region}.genes.json`));
    if (!response.ok) return null;
    return ((await response.json()) as { genes?: FigureGene[] }).genes ?? null;
  } catch {
    return null;
  }
}

/** Both formats come from the same self-contained SVG, so the PNG has the same title, genes and legend. */
export async function downloadFigure(format: "svg" | "png", input: FigureInput): Promise<void> {
  const genes = input.genes === undefined ? await loadGenes(input.graph.region_id) : input.genes;
  const svg = figureSvg({ ...input, genes });
  const blob = format === "svg" ? new Blob([svg], { type: "image/svg+xml" }) : await figurePng(svg);
  downloadBlob(`panloom-${input.graph.region_id}.${format}`, blob);
}
