import { useState, type Dispatch, type SetStateAction } from "react";
import { isLayoutRef } from "../app/prefs";
import type { LayoutMode, LayoutRef, ZoomLevel } from "../app/prefs";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import { count } from "../data/format";
import { Icon } from "./ui/Icon";
import { Kbd } from "./ui/Kbd";
import { MenuButton, type MenuItem } from "./ui/Menu";
import { useLayerStore } from "./ui/layerStore";
import { toast } from "./ui/toast";

type TFn = (text: Record<Lang, string>) => string;

const HINT_KEY = "panloom.bench.canvasHint";

function readHint(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(HINT_KEY) !== "0";
}

function Segment<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (key: T) => void;
  options: { key: T; label: string; hint?: string; disabled?: boolean; title?: string }[];
}) {
  return (
    <div className="wb-seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          role="radio"
          data-key={option.key}
          className={option.key === value ? "wb-seg__btn is-on" : "wb-seg__btn"}
          aria-checked={option.key === value}
          disabled={option.disabled}
          title={option.title ?? (option.hint ? `${option.label} (${option.hint})` : option.label)}
          onClick={() => onChange(option.key)}
        >
          <span>{option.label}</span>
          {option.hint ? <Kbd>{option.hint}</Kbd> : null}
        </button>
      ))}
    </div>
  );
}

function IconToggle({
  pressed,
  title,
  label,
  icon,
  onClick,
  disabled,
  mark,
}: {
  pressed?: boolean;
  title: string;
  label: string;
  icon: Parameters<typeof Icon>[0]["name"];
  onClick: () => void;
  disabled?: boolean;
  mark?: string;
}) {
  return (
    <button
      type="button"
      className={pressed ? "wb-icon-btn is-on" : "wb-icon-btn"}
      aria-pressed={pressed}
      aria-label={label}
      title={title}
      disabled={disabled}
      data-guide-btn={mark}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

export function GraphTools({
  lang,
  t,
  zoom = "overview",
  layout,
  setLayout,
  layoutRef,
  canSwitchRef,
  humanRef = true,
  setLayoutRef,
  ghosts,
  setGhosts,
  isolate,
  setIsolate,
  selected,
  comparing = false,
  applyLevel,
  coords,
  viewWindow,
  onZoomIn,
  onZoomOut,
  onFit,
  onZoomSelected,
  onReset,
  onFork,
  onCompare,
  onReconcile,
  graphKind = null,
  onGraphKind,
  setLayoutForGhosts,
}: {
  lang: Lang;
  t: TFn;
  zoom?: ZoomLevel;
  layout: LayoutMode;
  setLayout: (layout: LayoutMode) => void;
  layoutRef: LayoutRef;
  canSwitchRef: boolean;
  humanRef?: boolean;
  setLayoutRef: (ref: LayoutRef) => void;
  ghosts: boolean;
  setGhosts: Dispatch<SetStateAction<boolean>>;
  isolate: boolean;
  setIsolate: Dispatch<SetStateAction<boolean>>;
  selected: string | null;
  comparing?: boolean;
  applyLevel: (level: ZoomLevel) => void;
  coords?: string;
  viewWindow?: { start: number; end: number } | null;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onFit?: () => void;
  onZoomSelected?: () => void;
  onReset?: () => void;
  onFork?: () => void;
  onCompare?: () => void;
  onReconcile?: () => void;
  /** null when the window has only one graph. */
  graphKind?: "gbz" | "sv" | null;
  onGraphKind?: (next: "gbz" | "sv") => void;
  /** Ghost paths are drawn by the tube layout only. */
  setLayoutForGhosts?: () => void;
}) {
  const zh = lang === "zh";
  const legend = useLayerStore((s) => s.showLegend);
  const setShowLegend = useLayerStore((s) => s.setShowLegend);
  const [hint, setHint] = useState(readHint);

  const toggleGhosts = () => {
    // In blocks layout the ghost paths are invisible, so "on" also switches to tubes.
    const next = layout === "tubes" ? !ghosts : true;
    setGhosts(next);
    if (next && layout !== "tubes") {
      setLayoutForGhosts?.();
      toast(zh ? "浅带要用「管道」布局显示，已切过去" : "Ghost paths need the tube layout; switched to it");
    } else {
      toast(next ? (zh ? "浅带：淡影路径打开" : "Ghost paths on") : zh ? "浅带已关" : "Ghost paths off");
    }
  };

  const windowText =
    viewWindow != null
      ? zh
        ? `窗口 ${count(viewWindow.start)}–${count(viewWindow.end)}`
        : `win ${count(viewWindow.start)}–${count(viewWindow.end)}`
      : "";

  const moreItems: MenuItem[] = [
    {
      key: "zoom-sel",
      label: t(BENCH.zoomSelected),
      icon: "target",
      disabled: !selected,
      onSelect: () => {
        applyLevel("node");
        onZoomSelected?.();
      },
    },
    {
      key: "reset",
      label: t(BENCH.resetZoom),
      icon: "undo",
      onSelect: () => {
        applyLevel("overview");
        onReset?.();
      },
    },
    { key: "sep-quick", label: "", separator: true },
    {
      key: "fork",
      label: zh ? "选中分叉" : "Select fork",
      icon: "target",
      onSelect: () => onFork?.(),
    },
    {
      key: "compare",
      label: zh ? "打开对照" : "Open compare",
      icon: "swap",
      onSelect: () => onCompare?.(),
    },
    {
      key: "reconcile",
      label: zh ? "打开对账" : "Open reconcile",
      icon: "shield",
      onSelect: () => onReconcile?.(),
    },
    { key: "sep", label: "", separator: true },
    ...(canSwitchRef
      ? [
          {
            key: "GRCh38",
            label: "GRCh38",
            onSelect: () => setLayoutRef("GRCh38"),
          },
          {
            key: "CHM13",
            label: "CHM13",
            onSelect: () => setLayoutRef("CHM13"),
          },
          { key: "sep-ref", label: "", separator: true },
        ]
      : []),
    {
      key: "isolate",
      label: isolate ? (zh ? "取消只看选中" : "Show all paths") : t(BENCH.isolate),
      icon: "filter",
      onSelect: () =>
        setIsolate((value) => {
          const next = !value;
          if (next && !selected && !comparing) toast(zh ? "还没选路径，只看选中现在看不出变化" : "Nothing selected, isolate has no visible effect", "warn");
          else toast(next ? (zh ? "其余路径变淡，只留选中" : "Other paths dimmed") : zh ? "已恢复全部路径" : "All paths visible");
          return next;
        }),
    },
    {
      key: "ghosts",
      label: ghosts ? (zh ? "隐藏淡影路径" : "Hide ghost paths") : t(BENCH.ghosts),
      icon: "layers",
      onSelect: toggleGhosts,
    },
    {
      key: "legend",
      label: legend ? (zh ? "隐藏图例" : "Hide legend") : zh ? "图例" : "Legend",
      icon: "list",
      onSelect: () => setShowLegend(!legend),
    },
  ];

  return (
    <div className="bench__tools wb-viewbar" data-surface="graph-tools" data-guide="tools">
      <div className="wb-viewbar__main">
        <Segment
          label={zh ? "缩放级别" : "Zoom level"}
          value={zoom}
          onChange={applyLevel}
          options={[
            { key: "overview", label: zh ? "总览" : "Overview", hint: "1" },
            { key: "chain", label: zh ? "链" : "Chain", hint: "2" },
            { key: "bubble", label: zh ? "气泡" : "Bubble", hint: "3" },
            { key: "node", label: zh ? "节点" : "Node", hint: "4" },
          ]}
        />
        <Segment
          label={zh ? "布局" : "Layout"}
          value={layout}
          onChange={setLayout}
          options={[
            { key: "blocks", label: t(BENCH.blocks) },
            { key: "tubes", label: t(BENCH.tubes) },
          ]}
        />
        {graphKind && onGraphKind ? (
          <span className="wb-viewbar__graph" data-guide="graph-kind">
            <Segment
              label={zh ? "图的种类" : "Graph kind"}
              value={graphKind}
              onChange={onGraphKind}
              options={[
                { key: "gbz", label: zh ? "走法图" : "Walks", title: zh ? "GBZ 走法：节点多，路径是匿名 thread" : "GBZ walks: detailed, anonymous threads" },
                { key: "sv", label: zh ? "分叉图" : "Forks", title: zh ? "变异气泡：分叉清楚，能画样本单倍型" : "Variant bubbles: clear forks, sample haplotypes" },
              ]}
            />
          </span>
        ) : null}
        {canSwitchRef ? (
        <span className="wb-viewbar__ref" data-surface="layout-ref">
          <Segment
            label={t(BENCH.layoutRef)}
            value={layoutRef}
            onChange={(next) => {
              if (isLayoutRef(next)) setLayoutRef(next);
            }}
            options={[
              { key: "GRCh38", label: "GRCh38", title: "GRCh38" },
              { key: "CHM13", label: "CHM13", title: "CHM13" },
            ]}
          />
        </span>
        ) : humanRef ? (
          <span
            className="wb-viewbar__ref mono hint"
            data-surface="layout-ref"
            title={zh ? "path_names 没有第二条参考" : "path_names has no second reference"}
          >
            {layoutRef}
          </span>
        ) : null}
      </div>
      <div className="wb-viewbar__icons">
        <IconToggle mark="zoom-out" title={zh ? "缩小" : "Zoom out"} label={zh ? "缩小" : "Zoom out"} icon="minus" onClick={() => onZoomOut?.()} />
        <IconToggle mark="zoom-in" title={zh ? "放大" : "Zoom in"} label={zh ? "放大" : "Zoom in"} icon="plus" onClick={() => onZoomIn?.()} />
        <IconToggle mark="fit" title={zh ? "适应窗口" : "Fit"} label={zh ? "适应窗口" : "Fit"} icon="fit" onClick={() => onFit?.()} />
        <span className="wb-viewbar__rare">
          <IconToggle
            title={t(BENCH.zoomSelected)}
            label={t(BENCH.zoomSelected)}
            icon="target"
            disabled={!selected}
            onClick={() => {
              applyLevel("node");
              onZoomSelected?.();
            }}
          />
          <IconToggle
            title={t(BENCH.resetZoom)}
            label={t(BENCH.resetZoom)}
            icon="undo"
            onClick={() => {
              applyLevel("overview");
              onReset?.();
            }}
          />
          <IconToggle
            pressed={isolate}
            title={t(BENCH.isolate)}
            label={t(BENCH.isolate)}
            icon="filter"
            onClick={() =>
              setIsolate((value) => {
                const next = !value;
                if (next && !selected && !comparing) toast(zh ? "还没选路径，只看选中现在看不出变化" : "Nothing selected, isolate has no visible effect", "warn");
                else toast(next ? (zh ? "其余路径变淡，只留选中" : "Other paths dimmed") : zh ? "已恢复全部路径" : "All paths visible");
                return next;
              })
            }
          />
          <IconToggle
            pressed={ghosts}
            title={t(BENCH.ghosts)}
            label={t(BENCH.ghosts)}
            icon="layers"
            onClick={toggleGhosts}
          />
          <IconToggle
            pressed={legend}
            title={zh ? "图例" : "Legend"}
            label={zh ? "图例" : "Legend"}
            icon="list"
            onClick={() => setShowLegend(!legend)}
          />
        </span>
        <span className="wb-viewbar__more">
          <MenuButton label={zh ? "更多" : "More"} icon="more" align="end" compact items={moreItems} />
        </span>
      </div>
      <div className="wb-viewbar__end">
        <p className="wb-viewbar__pos mono" data-surface="view-pos" title={[coords, windowText].filter(Boolean).join(" · ")}>
          <span>{coords ?? ""}</span>
          {windowText ? <span>{windowText}</span> : null}
        </p>
        {hint ? (
          <p className="wb-viewbar__hint" data-surface="view-hint">
            <Icon name="drag" size={14} />
            <span>{zh ? "拖动平移 · 滚轮缩放 · 单击节点查看详情" : "Drag to pan · wheel to zoom · click a node to inspect"}</span>
            <button
              type="button"
              className="wb-icon-btn wb-icon-btn--tiny"
              aria-label={zh ? "关闭提示" : "Dismiss hint"}
              title={zh ? "关闭提示" : "Dismiss"}
              onClick={() => {
                setHint(false);
                try {
                  window.localStorage.setItem(HINT_KEY, "0");
                } catch {
                  /* storage blocked */
                }
              }}
            >
              <Icon name="x" size={12} />
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
