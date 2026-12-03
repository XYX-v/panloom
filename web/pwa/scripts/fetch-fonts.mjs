const fs = await import("node:fs/promises");
const path = await import("node:path");

const OUT = "E:/生物信息学/panloom/web/public/fonts";
await fs.mkdir(OUT, { recursive: true });

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const families = [
  {
    file: "bodoni-moda",
    url: "https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,400..500&display=swap",
  },
  {
    file: "spectral",
    url: "https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,300;0,400;1,400&display=swap",
  },
  {
    file: "ibm-plex-mono",
    url: "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400&display=swap",
  },
];

for (const fam of families) {
  const cssRes = await fetch(fam.url, { headers: { "User-Agent": UA } });
  const css = await cssRes.text();
  // Keep only the latin blocks (the last @font-face group per charset) and their woff2 urls.
  const blocks = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*{([^}]+)}/g)].map((m) => ({
    subset: m[1],
    body: m[2],
  }));
  const latin = blocks.filter((b) => b.subset === "latin");
  const picked = latin.length ? latin : blocks.slice(-1);
  const saved = [];
  for (const b of picked) {
    const url = /src:\s*url\(([^)]+)\)/.exec(b.body)?.[1];
    const style = /font-style:\s*(\w+)/.exec(b.body)?.[1] ?? "normal";
    const weight = /font-weight:\s*([^;]+);/.exec(b.body)?.[1]?.trim() ?? "400";
    if (!url) continue;
    const name = `${fam.file}-${style}-${weight.replace(/\s+/g, "_")}.woff2`;
    const buf = Buffer.from(await (await fetch(url, { headers: { "User-Agent": UA } })).arrayBuffer());
    await fs.writeFile(path.join(OUT, name), buf);
    saved.push({ name, style, weight, bytes: buf.length });
  }
  console.log(fam.file, JSON.stringify(saved));
}

const files = await fs.readdir(OUT);
let total = 0;
for (const f of files) total += (await fs.stat(path.join(OUT, f))).size;
console.log("files", files.length, "total", total, "bytes");
