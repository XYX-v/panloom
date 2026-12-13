import { useState } from "react";
import type { Lang } from "../../content/copy";
import { BENCH } from "../../content/copy";
import type { RegionId } from "../../app/prefs";
import { Icon, type IconName } from "../ui/Icon";

type TFn = (text: Record<Lang, string>) => string;

export function ExportSection({
  lang,
  t,
  region,
  exportPng,
  exportSvg,
  exportCsv,
  exportSession,
  exportCmd,
  copyView,
  copied,
  copiedView,
}: {
  lang: Lang;
  t: TFn;
  region: RegionId;
  exportPng: () => void;
  exportSvg: () => void;
  exportCsv: () => void;
  exportSession: () => void;
  exportCmd: () => void | Promise<void>;
  copyView: () => void | Promise<void>;
  copied: boolean;
  copiedView: boolean;
}) {
  const [last, setLast] = useState<string | null>(null);

  function run(filename: string, fn: () => void | Promise<void>) {
    void Promise.resolve(fn()).then(() => {
      setLast(filename);
    });
  }

  const rows: { key: string; icon: IconName; label: string; file: string; surface: string; onClick: () => void }[] = [
    {
      key: "png",
      icon: "grid",
      label: "PNG",
      file: `panloom-${region}.png`,
      surface: "export-png",
      onClick: () => run(`panloom-${region}.png`, exportPng),
    },
    {
      key: "svg",
      icon: "layers",
      label: "SVG",
      file: `panloom-${region}.svg`,
      surface: "export-svg",
      onClick: () => run(`panloom-${region}.svg`, exportSvg),
    },
    {
      key: "csv",
      icon: "list",
      label: "CSV",
      file: `panloom-${region}-completion.csv`,
      surface: "export-csv",
      onClick: () => run(`panloom-${region}-completion.csv`, exportCsv),
    },
    {
      key: "session",
      icon: "download",
      label: t(BENCH.exportSession),
      file: `JSON+HTML+BED+GFA+VCF+reproduce.sh`,
      surface: "export-session",
      onClick: () => run(`panloom-${region}-session.json`, exportSession),
    },
    {
      key: "cmd",
      icon: "copy",
      label: copied ? (lang === "zh" ? "已复制" : "Copied") : "eval-m2",
      file: "eval-m2",
      surface: "export-cmd",
      onClick: () => run("eval-m2", () => void exportCmd()),
    },
    {
      key: "link",
      icon: "link",
      label: copiedView ? t(BENCH.copiedView) : t(BENCH.copyView),
      file: "view URL",
      surface: "export-link",
      onClick: () => run("view URL", () => void copyView()),
    },
  ];

  return (
    <div className="wb-side__stack" data-block="download">
      <ul className="wb-export-list">
        {rows.map((row) => (
          <li key={row.key}>
            <button type="button" className="wb-export-row" data-surface={row.surface} onClick={row.onClick}>
              <span className="wb-export-row__icon" aria-hidden="true">
                <Icon name={row.icon} size={16} />
              </span>
              <span className="wb-export-row__text">
                <span className="wb-export-row__label">{row.label}</span>
                <span className="wb-export-row__file mono">{row.file}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="wb-side__hint">
        {lang === "zh"
          ? "会话包含 JSON、HTML、BED、GFA、VCF 与 reproduce.sh。"
          : "Session bundle: JSON, HTML, BED, GFA, VCF, and reproduce.sh."}
      </p>
      {last ? (
        <p className="wb-side__status" role="status">
          {lang === "zh" ? `已导出 ${last}` : `Exported ${last}`}
        </p>
      ) : null}
    </div>
  );
}
