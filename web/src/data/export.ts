export const APP_VERSION = "v1.12.1";
export const APP_LICENSE = "MIT";

export const RECONCILE_CATS = [
  { key: "match", zh: "一致", en: "match" },
  { key: "graph_only", zh: "仅图", en: "graph only" },
  { key: "linear_only", zh: "仅线性", en: "linear only" },
  { key: "allele_mismatch", zh: "等位不符", en: "allele mismatch" },
  { key: "incomparable", zh: "不可比", en: "incomparable" },
] as const;

export type ReconcileCatKey = (typeof RECONCILE_CATS)[number]["key"];

export interface SessionSnapshot {
  region: string;
  graph: string;
  thread: string | null;
  hap: string | null;
  hap2: string | null;
  node: string | null;
  method: string;
  mask: string;
  url: string;
  reconcile_totals?: Partial<Record<string, number>> | null;
  decision?: {
    protocol: string;
    I: number;
    R: number;
    A: number;
    unevaluable: number;
    match_rate?: number;
    not_clinical: true;
  } | null;
}

export function sessionJson(snapshot: SessionSnapshot): string {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function catCount(totals: SessionSnapshot["reconcile_totals"], key: string): string {
  const n = totals?.[key];
  return n == null ? "n/a" : String(n);
}

/** Session HTML uses only snapshot fields plus one honest limit sentence. No invented scores. */
export function sessionHtml(snapshot: SessionSnapshot, limit: string): string {
  const cell = (key: string, value: string | null) =>
    `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(value ?? "")}</td></tr>`;
  const catRows = RECONCILE_CATS.map(
    (item) => `<tr><td>${escapeHtml(item.key)}</td><td>${escapeHtml(catCount(snapshot.reconcile_totals, item.key))}</td></tr>`,
  ).join("\n");
  return `<!doctype html>
<meta charset="utf-8">
<title>PanLoom ${escapeHtml(snapshot.region)} session</title>
<style>body{font:16px/1.45 Segoe UI,sans-serif;max-width:40rem;margin:1.5rem auto;color:#1a1713;background:#f6f3eb}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #d4ccbe;padding:4px 8px;text-align:left}th{font-weight:600;width:8rem}pre{background:#fff;padding:8px;overflow:auto}</style>
<h1>PanLoom ${escapeHtml(snapshot.region)} session</h1>
<p>Research and teaching only. Not for clinical decisions. ${escapeHtml(APP_VERSION)} ${escapeHtml(APP_LICENSE)}.</p>
<table>
${cell("url", snapshot.url)}
${cell("region", snapshot.region)}
${cell("graph", snapshot.graph)}
${cell("thread", snapshot.thread)}
${cell("hap", snapshot.hap)}
${cell("hap2", snapshot.hap2)}
${cell("node", snapshot.node)}
${cell("method", snapshot.method)}
${cell("mask", snapshot.mask)}
${snapshot.decision ? cell("decision I/R/A/?", `${snapshot.decision.I}/${snapshot.decision.R}/${snapshot.decision.A}/${snapshot.decision.unevaluable}`) : ""}
${snapshot.decision ? cell("decision protocol", snapshot.decision.protocol) : ""}
${snapshot.decision ? cell("decision", `${snapshot.region} single-site attention_v2. Not retrained. Not clinical. Pooled rare 0.495 is not this set.`) : ""}
</table>
<table>
<thead><tr><th>category</th><th>n</th></tr></thead>
<tbody>
${catRows}
</tbody>
</table>
<p>Reproduce M2 scores from published JSON (no new training):</p>
<pre>python -m panloom eval-m2
python -m panloom export --region ${escapeHtml(snapshot.region)}</pre>
<p>${escapeHtml(limit)}</p>
`;
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u16(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff]);
}

function u32(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]);
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, part) => n + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** Store-only ZIP. One download for the session pack. Does not invent files. */
export function zipStore(files: readonly { name: string; body: string | Uint8Array }[]): Blob {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name.replace(/\\/g, "/"));
    const data = typeof file.body === "string" ? encodeUtf8(file.body) : file.body;
    const crc = crc32(data);
    const size = data.length;
    const flags = u16(0x0800);
    const local = concatBytes(
      new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
      u16(20),
      flags,
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(size),
      u32(size),
      u16(name.length),
      u16(0),
      name,
      data,
    );
    const central = concatBytes(
      new Uint8Array([0x50, 0x4b, 0x01, 0x02]),
      u16(20),
      u16(20),
      flags,
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(size),
      u32(size),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    );
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const central = concatBytes(...centrals);
  const eocd = concatBytes(
    new Uint8Array([0x50, 0x4b, 0x05, 0x06]),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(central.length),
    u32(offset),
    u16(0),
  );
  const packed = concatBytes(...locals, central, eocd);
  const copy = new ArrayBuffer(packed.byteLength);
  new Uint8Array(copy).set(packed);
  return new Blob([copy], { type: "application/zip" });
}

export function bakeSvg(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const root = getComputedStyle(document.documentElement);
  const replace = (value: string | null): string | null => {
    if (!value || !value.includes("var(")) return value;
    return value.replace(/var\((--[a-z0-9-]+)\)/gi, (_, name: string) => {
      const resolved = root.getPropertyValue(name).trim();
      return resolved || "currentColor";
    });
  };
  const walk = (el: Element) => {
    for (const attr of ["stroke", "fill", "color"]) {
      const next = replace(el.getAttribute(attr));
      if (next) el.setAttribute(attr, next);
    }
    for (const child of Array.from(el.children)) walk(child);
  };
  walk(clone);
  const xml = new XMLSerializer().serializeToString(clone);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${xml}`;
}

export async function svgToPng(svg: SVGSVGElement): Promise<Blob> {
  const xml = bakeSvg(svg);
  const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    const scale = 2;
    canvas.width = Math.max(1, Math.round(svg.clientWidth * scale));
    canvas.height = Math.max(1, Math.round(svg.clientHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((out) => (out ? resolve(out) : reject(new Error("png"))), "image/png");
    });
    return png;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function toCsv(headers: string[], rows: Array<Array<string | number>>): string {
  const cell = (value: string | number) => {
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [headers.map(cell).join(","), ...rows.map((row) => row.map(cell).join(","))].join("\n") + "\n";
}

export function decisionCsv(input: {
  haplotypes: readonly string[];
  labels: readonly string[];
  reasons: readonly string[];
  observed: readonly { id: string; observed: string }[];
  sites: readonly { pos: number; gene_overlap?: string[] }[];
  hap?: string | null;
}): string {
  const byId = new Map(input.observed.map((row) => [row.id, row.observed]));
  const headers = ["haplotype", "site_index", "pos", "allele", "label", "reason", "genes"];
  const out: Array<Array<string | number>> = [];
  const letters = new Set(["R", "A", "?"]);
  for (let h = 0; h < input.haplotypes.length; h += 1) {
    const hap = input.haplotypes[h] ?? "";
    if (input.hap && hap !== input.hap) continue;
    const labels = input.labels[h] ?? "";
    const reasons = input.reasons[h] ?? "";
    const observed = byId.get(hap) ?? "";
    for (let i = 0; i < labels.length; i += 1) {
      const label = labels[i] ?? "?";
      if (!input.hap && !letters.has(label)) continue;
      const site = input.sites[i];
      out.push([
        hap,
        i,
        site?.pos ?? "",
        observed[i] ?? "",
        label,
        reasons[i] ?? "",
        (site?.gene_overlap ?? []).join(";"),
      ]);
    }
  }
  return toCsv(headers, out);
}

export function completionCsv(
  rows: readonly { id: string; observed: string; predicted: string; masked: string }[],
  bubbles: readonly string[],
): string {
  const headers = ["haplotype", "bubble", "observed", "predicted", "masked", "match"];
  const out: Array<Array<string | number>> = [];
  for (const row of rows) {
    for (let i = 0; i < bubbles.length; i += 1) {
      const observed = row.observed[i] ?? "";
      const predicted = row.predicted[i] ?? "";
      const masked = row.masked[i] === "1" ? 1 : 0;
      out.push([row.id, bubbles[i] ?? String(i), observed, predicted, masked, observed === predicted ? 1 : 0]);
    }
  }
  return toCsv(headers, out);
}

export interface BedRow {
  chrom?: string;
  start?: number;
  end?: number;
  name?: string;
}

/** BED from in-memory gene or bubble coords. Empty header when no coords. */
export function toBed(rows: readonly BedRow[]): string {
  const header = "chrom\tstart\tend\tname";
  const body: string[] = [];
  for (const row of rows) {
    if (!row.chrom || row.start == null || row.end == null) continue;
    if (!Number.isFinite(row.start) || !Number.isFinite(row.end)) continue;
    body.push(`${row.chrom}\t${Math.trunc(row.start)}\t${Math.trunc(row.end)}\t${row.name ?? "."}`);
  }
  return `${header}\n${body.length ? `${body.join("\n")}\n` : ""}`;
}

export interface GfaNode {
  id: string;
  length?: number;
  so?: number | null;
  preview?: string;
}

export interface GfaEdge {
  from: string;
  to: string;
}

export interface GfaWalk {
  name: string;
  nodes: readonly string[];
}

/**
 * GFA from the already loaded view graph. W/P only when a selected walk is
 * loaded and path_count > 0. Never invents SAMPLE names. Never writes P when
 * walks are missing.
 */
export function toGfa(
  graph: {
    region_id?: string;
    reference?: string;
    path_count?: number;
    nodes: readonly GfaNode[];
    edges: readonly GfaEdge[];
  },
  walk?: GfaWalk | null,
): string {
  const lines = ["H\tVN:Z:1.0"];
  if (graph.reference) lines.push(`H\tRS:Z:${graph.reference}`);
  if (graph.region_id) lines.push(`H\tRG:Z:${graph.region_id}`);
  for (const node of graph.nodes) {
    const seq = (node.preview ?? "").replace(/[\t\n\r]/g, "") || "N";
    let extra = `\tLN:i:${Math.max(0, Math.trunc(node.length ?? seq.length))}`;
    if (node.so != null && Number.isFinite(node.so)) extra += `\tSO:i:${Math.trunc(node.so)}`;
    lines.push(`S\t${node.id}\t${seq}${extra}`);
  }
  for (const edge of graph.edges) {
    lines.push(`L\t${edge.from}\t+\t${edge.to}\t+\t0M`);
  }
  const pathCount = graph.path_count ?? 0;
  if (walk && walk.name && walk.nodes.length && pathCount > 0) {
    const segs = walk.nodes.map((id) => `${id}+`).join(",");
    lines.push(`P\t${walk.name}\t${segs}\t*`);
  }
  return `${lines.join("\n")}\n`;
}

export interface ReconcileVcfRecord {
  pos?: number;
  ref?: string;
  alt?: string;
  category?: string;
}

/** VCF-like listing of in-memory reconcile records. Not a genotype VCF. */
export function toReconcileVcf(chrom: string, records: readonly ReconcileVcfRecord[]): string {
  const lines = [
    "##fileformat=VCFv4.2",
    "##source=PanLoom reconcile records. Not a genotype VCF. Not haplotype calls.",
    '##INFO=<ID=category,Number=1,Type=String,Description="reconcile category from in-memory records">',
    "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO",
  ];
  for (const rec of records) {
    if (rec.pos == null) continue;
    const ref = rec.ref || "N";
    const alt = rec.alt || ".";
    const cat = rec.category || ".";
    lines.push(`${chrom}\t${Math.trunc(rec.pos)}\t.\t${ref}\t${alt}\t.\t.\tcategory=${cat}`);
  }
  return `${lines.join("\n")}\n`;
}

export function reproduceSh(region: string): string {
  return [
    "#!/usr/bin/env sh",
    "set -eu",
    "# Replay published JSON. No new training.",
    "python -m panloom eval-m2",
    `python -m panloom export --region ${region}`,
    "",
  ].join("\n");
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
