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

/** Published decision-desk files, `decision/<region>/<region>.<name>.json`. */
const DECISION_REGIONS = ["c4", "mhc-ii", "amy1", "lpa", "kir", "cfh"] as const;
const DECISION_FILES = ["provenance", "summary", "cells", "loo", "samples", "typing_panel", "genes"] as const;

function DecisionDownloads({ lang }: { lang: "zh" | "en" }) {
  const zh = lang === "zh";
  const link = (path: string, label: string) => (
    <a key={path} className="btn btn--quiet" href={publicUrl(path)} download={path.split("/").pop()}>
      {label}
    </a>
  );
  return (
    <div id="decision-files">
      <h3>{zh ? "决策台与来源文件" : "Decision desk and provenance files"}</h3>
      <p className="hint">
        {zh
          ? "provenance：脚本、模型参数、种子与输入文件的 sha256；summary：逐位点计数；cells：逐单元格标签与原因码；loo：逐个体留一；samples：样本信息；typing_panel：分型位点组合；genes：基因坐标；reconcile：图与线性对账清单。仅供研究与教学，不用于临床。"
          : "provenance: script, model settings, seed and input sha256; summary: per-site counts; cells: per-cell labels and reason codes; loo: leave-one-individual-out; samples: sample information; typing_panel: typing site sets; genes: gene coordinates; reconcile: graph vs linear list. Research and teaching only. Not for clinical use."}
      </p>
      <ul>
        {DECISION_REGIONS.map((region) => (
          <li key={region}>
            <span className="mono">{region}</span>{" "}
            {DECISION_FILES.map((name) => link(`decision/${region}/${region}.${name}.json`, name))}
            {region === "c4" ? link("decision/c4/c4.labels.json", "labels") : null}
            {link(`regions/${region}.reconcile.json`, "reconcile")}
          </li>
        ))}
        <li>{link("decision/compare.json", "compare.json")}</li>
      </ul>
    </div>
  );
}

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
              ? "本机：python -m panloom eval-m2 打印已发表 M2；python -m panloom export-demo 重写 web/public/api/。"
              : "Local: python -m panloom eval-m2 prints published M2; python -m panloom export-demo rewrites web/public/api/."}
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
            {copied === "repro" ? (lang === "zh" ? "已复制" : "Copied") : lang === "zh" ? "复制 eval-m2" : "Copy eval-m2"}
          </button>
        </>
      }
      result={
        lang === "zh"
          ? "点左侧端点预览 JSON。curl Pages 对应公开站点。"
          : "Preview JSON from the list. curl Pages hits the public site."
      }
      next={<DecisionDownloads lang={lang} />}
    >
      <pre className="json-preview">
        <code>{preview}</code>
      </pre>
    </Explorer>
  );
}
