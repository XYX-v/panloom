import { useEffect, useState } from "react";
import { DATA, PAGES_ORIGIN, REPRO_CMD } from "../content/copy";
import { copyText } from "../data/export";
import { publicUrl } from "../model/asset";
import { Explorer } from "./Explorer";
import { useTrial } from "./trial";

const ENDPOINTS = [
  { path: "api/regions.json", label: "regions.json" },
  { path: "api/failures.json", label: "failures.json" },
  { path: "api/models/m1.json", label: "models/m1.json" },
  { path: "api/models/m2.json", label: "models/m2.json" },
  { path: "api/demo/completion.json", label: "demo/completion.json" },
  { path: "api/openapi.yaml", label: "openapi.yaml" },
] as const;

const LIMIT = 4000;

export function Data() {
  const { lang, t } = useTrial();
  const [path, setPath] = useState<(typeof ENDPOINTS)[number]["path"]>("api/regions.json");
  const [preview, setPreview] = useState("loading…");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(publicUrl(path))
      .then((response) => response.text())
      .then((text) => {
        if (!live) return;
        setPreview(text.length > LIMIT ? `${text.slice(0, LIMIT)}\n…` : text);
      })
      .catch((error: unknown) => {
        if (live) setPreview(String(error));
      });
    return () => {
      live = false;
    };
  }, [path]);

  const relative = publicUrl(path);
  const pages = `${PAGES_ORIGIN}/${path}`;
  const curlPages = `curl -s ${pages}`;
  const curlLocal = `curl -s ${relative.startsWith("http") ? relative : `http://127.0.0.1:5191/${path}`}`;

  async function copy(label: string, text: string) {
    const ok = await copyText(text);
    setCopied(ok ? label : null);
  }

  return (
    <Explorer
      id="data"
      page
      title={t(DATA.title)}
      lead={t(DATA.lead)}
      controls={
        <>
          <ul className="endpoints">
            {ENDPOINTS.map((item) => (
              <li key={item.path}>
                <button type="button" className={item.path === path ? "is-on" : undefined} onClick={() => setPath(item.path)}>
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">
            {lang === "zh"
              ? "CLI：python -m panloom eval-m2 打印已发表 M2；python -m panloom export-demo 重写 web/public/api/。"
              : "CLI: python -m panloom eval-m2 prints published M2; python -m panloom export-demo rewrites web/public/api/."}
          </p>
        </>
      }
      caption={<span className="mono">{path}</span>}
      downloads={
        <>
          <button type="button" className="btn btn--quiet" onClick={() => copy("pages", curlPages)}>
            {copied === "pages" ? (lang === "zh" ? "已复制" : "Copied") : "curl Pages"}
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => copy("local", curlLocal)}>
            {copied === "local" ? (lang === "zh" ? "已复制" : "Copied") : "curl local"}
          </button>
          <button type="button" className="btn btn--quiet" onClick={() => copy("repro", REPRO_CMD)}>
            {copied === "repro" ? (lang === "zh" ? "已复制" : "Copied") : lang === "zh" ? "复制复现命令" : "Copy reproduce command"}
          </button>
        </>
      }
      result={
        lang === "zh"
          ? "静态只读 API。点左侧端点预览 JSON，复制 curl 即可在 Pages 或本机拿到同一份数字。"
          : "Static read-only API. Open an endpoint, copy curl, and fetch the same JSON from Pages or locally."
      }
    >
      <pre className="json-preview">
        <code>{preview}</code>
      </pre>
    </Explorer>
  );
}
