import { useMemo, useRef, useState } from "react";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import { Kbd } from "./ui/Kbd";
import { useDialogFocus } from "./ui/useDialogFocus";

type TFn = (text: Record<Lang, string>) => string;

const GROUPS: { id: string; zh: string; en: string; items: { keys: string[]; zh: string; en: string }[] }[] = [
  {
    id: "nav",
    zh: "导航",
    en: "Navigate",
    items: [
      { keys: ["/"], zh: "聚焦搜索", en: "Focus search" },
      { keys: ["Ctrl", "K"], zh: "命令面板", en: "Command palette" },
      { keys: ["1"], zh: "总览", en: "Overview" },
      { keys: ["2"], zh: "链", en: "Chain" },
      { keys: ["3"], zh: "气泡", en: "Bubble" },
      { keys: ["4"], zh: "节点", en: "Node" },
      { keys: ["Esc"], zh: "关帮助、关搜索、清悬停", en: "Close help, search, hover" },
    ],
  },
  {
    id: "sel",
    zh: "选择",
    en: "Select",
    items: [
      { keys: ["J"], zh: "下一处不一致或对账位点", en: "Next mismatch or reconcile site" },
      { keys: ["K"], zh: "上一处不一致或对账位点", en: "Previous mismatch or reconcile site" },
      { keys: ["click"], zh: "点节点或矩阵行选中", en: "Click a node or matrix row" },
      { keys: ["2× row"], zh: "第一行主单倍型，第二行对照", en: "First row is hap, second is compare" },
      { keys: ["←↑↓→"], zh: "矩阵里移动（Tab 进出矩阵只算一站）", en: "Move inside the matrix (it is a single tab stop)" },
      { keys: ["Home", "End", "PgUp", "PgDn"], zh: "矩阵行首、行尾、翻页", en: "Matrix row start, row end, page" },
      { keys: ["Enter", "Space"], zh: "选中当前矩阵格", en: "Activate the focused matrix cell" },
    ],
  },
  {
    id: "view",
    zh: "视图",
    en: "View",
    items: [
      { keys: ["D"], zh: "演示 / 暂停", en: "Demo / pause" },
      { keys: ["R"], zh: "重置视图", en: "Reset view" },
      { keys: ["F"], zh: "只保留选中路径", en: "Isolate selected path" },
      { keys: ["drag"], zh: "拖动平移画布", en: "Drag to pan" },
      { keys: ["wheel"], zh: "滚轮缩放", en: "Wheel to zoom" },
      { keys: ["?"], zh: "打开快捷键", en: "Open this help" },
    ],
  },
  {
    id: "export",
    zh: "导出",
    en: "Export",
    items: [
      { keys: ["Share"], zh: "复制当前 URL 会话", en: "Copy the current URL session" },
      { keys: ["Export"], zh: "PNG / SVG / CSV / 会话包 / eval-m2", en: "PNG / SVG / CSV / session pack / eval-m2" },
    ],
  },
];

const HOW = {
  zh: [
    "顶栏搜基因、节点、单倍型或坐标，或直接点图。",
    "矩阵点两行对照单倍型；J / K 跳到不一致。",
    "看图 / 补全 / 审计 / 结果会切换左侧与底栏。",
    "分享复制链接，导出下拉出图或会话包。",
  ],
  en: [
    "Search a gene, node, haplotype, or coordinate, or click the graph.",
    "Click two matrix rows to compare; J / K jumps mismatches.",
    "Look / Impute / Audit / Results switch the rail and dock.",
    "Share copies the URL; Export writes PNG, SVG, CSV, or a session pack.",
  ],
};

export function HelpDialog({
  lang,
  t,
  onClose,
  onReplayGuide,
}: {
  lang: Lang;
  t: TFn;
  onClose: () => void;
  onReplayGuide?: () => void;
}) {
  const [q, setQ] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);
  useDialogFocus(true, rootRef, onClose, filterRef);
  const needle = q.trim().toLowerCase();
  const groups = useMemo(
    () =>
      GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (!needle) return true;
          const blob = `${item.keys.join(" ")} ${item.zh} ${item.en} ${group.zh} ${group.en}`.toLowerCase();
          return blob.includes(needle);
        }),
      })).filter((group) => group.items.length),
    [needle],
  );

  return (
    <div className="help" data-surface="help" role="dialog" aria-modal="true" aria-label={t(BENCH.help)} ref={rootRef}>
      <div className="help__panel">
        <h2>{t(BENCH.help)}</h2>
        <ol className="help__how">
          {HOW[lang].map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
        <input
          ref={filterRef}
          className="help__filter"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          placeholder={lang === "zh" ? "搜索快捷键" : "Search shortcuts"}
          aria-label={lang === "zh" ? "搜索快捷键" : "Search shortcuts"}
        />
        {groups.length ? (
          groups.map((group) => (
            <section key={group.id} className="help__group">
              <h3>{lang === "zh" ? group.zh : group.en}</h3>
              <table>
                <tbody>
                  {group.items.map((item) => (
                    <tr key={item.keys.join("-")}>
                      <th>
                        {item.keys.map((key) => (
                          <Kbd key={key}>{key}</Kbd>
                        ))}
                      </th>
                      <td>{lang === "zh" ? item.zh : item.en}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))
        ) : (
          <p className="help__empty">{lang === "zh" ? "没有匹配的快捷键。" : "No matching shortcuts."}</p>
        )}
        <div className="help__actions">
          <button
            type="button"
            className="btn btn--quiet"
            data-guide-replay
            onClick={() => {
              onReplayGuide?.();
            }}
          >
            {lang === "zh" ? "重新看导览" : "Replay guide"}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {lang === "zh" ? "关闭" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
