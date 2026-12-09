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

/** Session HTML uses only snapshot fields plus one honest limit sentence. No invented scores. */
export function sessionHtml(snapshot: SessionSnapshot, limit: string): string {
  const cell = (key: string, value: string | null) =>
    `<tr><th>${escapeHtml(key)}</th><td>${escapeHtml(value ?? "")}</td></tr>`;
  return `<!doctype html>
<meta charset="utf-8">
<title>PanLoom ${escapeHtml(snapshot.region)} session</title>
<style>body{font:16px/1.45 Segoe UI,sans-serif;max-width:40rem;margin:1.5rem auto;color:#1a1713;background:#f6f3eb}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #d4ccbe;padding:4px 8px;text-align:left}th{font-weight:600;width:8rem}pre{background:#fff;padding:8px;overflow:auto}</style>
<h1>PanLoom ${escapeHtml(snapshot.region)} session</h1>
<p>Research and teaching only. Not for clinical decisions.</p>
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
</table>
<p>Reproduce M2 scores from published JSON (no new training):</p>
<pre>python -m panloom eval-m2</pre>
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

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
