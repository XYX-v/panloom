import type { AlleleMatrix, ReconcileRecord } from "../model/alleles";
import type { State } from "../model/logic";
import { sessionDocument } from "../model/logic";
import type { ViewGraph } from "./regionGraph";

function save(name: string, body: string, type: string) {
  const blob = new Blob([body], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function downloadSession(state: State) {
  save("session.panloom.json", JSON.stringify(sessionDocument(state, new Date().toISOString()), null, 2), "application/json");
}

export function downloadSessionHtml(state: State) {
  const doc = sessionDocument(state, new Date().toISOString());
  save(
    "session.panloom.html",
    `<!doctype html><meta charset="utf-8"><title>PanLoom session</title><h1>PanLoom session</h1><p>Research and teaching only. Not for clinical decisions.</p><p>region ${doc.selected_region_id ?? "none"} · color ${doc.color_mode} · level ${doc.level}</p><p>This HTML is the UI session. Graph, BED and GFA come from panloom export.</p><pre>${escapeHtml(JSON.stringify(doc, null, 2))}</pre>`,
    "text/html",
  );
}

export function downloadText(name: string, body: string) {
  save(name, body, "text/plain");
}

export function bubbleCsv(
  bubbles: { id: string; kind: string; start: number; end: number; members: string[] }[],
  genesOf: (bubble: { start: number; end: number }) => string[],
  reconcileOf?: (bubble: { start: number; end: number }) => string,
) {
  const rows = ["id,kind,start,end,members,genes,reconcile"];
  for (const bubble of bubbles) {
    rows.push(
      [
        bubble.id,
        bubble.kind,
        bubble.start,
        bubble.end,
        bubble.members.length,
        genesOf(bubble).join(";"),
        reconcileOf?.(bubble) ?? "",
      ].join(","),
    );
  }
  return rows.join("\n") + "\n";
}

export function bubbleBed(chrom: string, bubbles: { id: string; kind: string; start: number; end: number; members: string[] }[]) {
  const rows = ["#chrom\tstart\tend\tname\tkind\tmembers"];
  for (const bubble of bubbles) {
    rows.push(`${chrom}\t${bubble.start}\t${bubble.end}\t${bubble.id}\t${bubble.kind}\t${bubble.members.length}`);
  }
  return rows.join("\n") + "\n";
}

export function reconcileVcf(chrom: string, records: ReconcileRecord[]) {
  const lines = [
    "##fileformat=VCFv4.2",
    "##source=PanLoom reconcile records. Not a haplotype walk.",
    '##INFO=<ID=CAT,Number=1,Type=String,Description="reconcile category">',
    "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO",
  ];
  for (const record of records) {
    if (record.pos == null) continue;
    lines.push(`${chrom}\t${record.pos}\t.\t${record.ref || "N"}\t${record.alt || "."}\t.\t.\tCAT=${record.category}`);
  }
  return lines.join("\n") + "\n";
}

export function subgraphGfa(graph: ViewGraph) {
  const lines = ["H\tVN:Z:1.0", `H\tRS:Z:${graph.reference}`, `H\tRG:Z:${graph.region_id}`];
  for (const node of graph.nodes) {
    const seq = node.preview || "N";
    let extra = `\tLN:i:${node.length}`;
    if (node.so != null) extra += `\tSO:i:${node.so}`;
    lines.push(`S\t${node.id}\t${seq}${extra}`);
  }
  for (const edge of graph.edges) {
    lines.push(`L\t${edge.from}\t+\t${edge.to}\t+\t0M`);
  }
  return lines.join("\n") + "\n";
}

export function clusterOrder(names: string[], calls: string[] | undefined) {
  if (!calls || calls.length !== names.length) return names.map((_, index) => index);
  const used = new Set<number>([0]);
  const order = [0];
  let current = 0;
  while (order.length < names.length) {
    let best = -1;
    let bestScore = -1;
    for (let index = 0; index < names.length; index += 1) {
      if (used.has(index)) continue;
      const score = hapSimilarity(calls[current], calls[index]);
      if (score > bestScore) {
        bestScore = score;
        best = index;
      }
    }
    if (best < 0) break;
    used.add(best);
    order.push(best);
    current = best;
  }
  return order;
}

export function hapSimilarity(left: string, right: string) {
  const n = Math.min(left.length, right.length);
  let score = 0;
  for (let i = 0; i < n; i += 1) {
    const a = left[i];
    const b = right[i];
    if (a === b && a !== "." && a !== "u") score += 1;
  }
  return score;
}

export function compareBed(
  chrom: string,
  diffs: { id: string; a: string; b: string }[],
  bubbles: { id: string; start: number; end: number }[],
) {
  const byId = new Map(bubbles.map((bubble) => [bubble.id, bubble]));
  const rows = ["#chrom\tstart\tend\tname\ta\tb"];
  for (const diff of diffs) {
    const bubble = byId.get(diff.id);
    if (!bubble) continue;
    rows.push(`${chrom}\t${bubble.start}\t${bubble.end}\t${diff.id}\t${diff.a}\t${diff.b}`);
  }
  return rows.join("\n") + "\n";
}

export function compareVcf(
  chrom: string,
  diffs: { id: string; a: string; b: string }[],
  bubbles: { id: string; start: number }[],
) {
  const byId = new Map(bubbles.map((bubble) => [bubble.id, bubble]));
  const lines = [
    "##fileformat=VCFv4.2",
    "##source=PanLoom wave VCF haplotype pair. POS is the bubble reference start. Not a graph walk.",
    '##INFO=<ID=A,Number=1,Type=String,Description="allele on haplotype A">',
    '##INFO=<ID=B,Number=1,Type=String,Description="allele on haplotype B">',
    "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO",
  ];
  for (const diff of diffs) {
    const bubble = byId.get(diff.id);
    if (!bubble) continue;
    lines.push(`${chrom}\t${bubble.start}\t${diff.id}\t.\t.\t.\t.\tA=${diff.a};B=${diff.b}`);
  }
  return lines.join("\n") + "\n";
}

export function waveDiffs(alleles: AlleleMatrix, hapA: string, hapB: string) {
  const i = alleles.haplotypes.indexOf(hapA);
  const j = alleles.haplotypes.indexOf(hapB);
  if (i < 0 || j < 0 || !alleles.bubble_calls || !alleles.bubble_ids) return [];
  const left = alleles.bubble_calls[i];
  const right = alleles.bubble_calls[j];
  const out: { id: string; a: string; b: string }[] = [];
  for (let col = 0; col < alleles.bubble_ids.length; col += 1) {
    if (left[col] !== right[col]) out.push({ id: alleles.bubble_ids[col], a: left[col], b: right[col] });
  }
  return out;
}

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
