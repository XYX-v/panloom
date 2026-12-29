import { Pills } from "../../app/Explorer";
import { isColorMode } from "../../app/prefs";
import type { ColorMode, ZoomLevel } from "../../app/prefs";
import type { Lang } from "../../content/copy";
import { BENCH } from "../../content/copy";
import { COLORS } from "../constants";
import { useLayerStore } from "../ui/layerStore";
import { toast } from "../ui/toast";

type TFn = (text: Record<Lang, string>) => string;

const SWATCH: Record<ColorMode, string> = {
  backbone: "linear-gradient(90deg,#1d3f66,#1d3f66)",
  length: "linear-gradient(90deg,#cfd8e3,#1d3f66)",
  occupancy: "linear-gradient(90deg,#f4e4b2,#c47b16,#1d3f66)",
  gene: "linear-gradient(90deg,#e8eef6,#c5d4e6,#8aabc6,#5a7aad,#2a4a84)",
  reconcile: "linear-gradient(90deg,#1d3f66,#e5a50a,#1f8a84,#b13507,#5c6573)",
  blind: "linear-gradient(90deg,#f4e4b2,#b13507)",
  confidence: "linear-gradient(90deg,#d0d0d0,#2f6f4e)",
};

const LEGEND: Record<ColorMode, { zh: string; en: string }> = {
  backbone: { zh: "主干节点与旁路", en: "Backbone vs off-backbone" },
  length: { zh: "节点长度，短→长", en: "Node length, short → long" },
  occupancy: { zh: "走法占用，低→高", en: "Walk occupancy, low → high" },
  gene: { zh: "重叠基因着色", en: "Overlapping gene colours" },
  reconcile: { zh: "对账类别色", en: "Reconcile category colours" },
  blind: { zh: "线性盲区分数", en: "Linear blind-spot score" },
  confidence: { zh: "补全置信", en: "Imputation confidence" },
};

export function LayersSection({
  lang,
  t,
  activeColor,
  setColor,
  disableReason,
  color,
  zoom,
  applyLevel,
}: {
  lang: Lang;
  t: TFn;
  activeColor: ColorMode;
  setColor: (color: ColorMode) => void;
  disableReason: Partial<Record<ColorMode, string>>;
  color: ColorMode;
  zoom: ZoomLevel;
  applyLevel: (level: ZoomLevel) => void;
}) {
  const ghosts = useLayerStore((s) => s.ghosts);
  const isolate = useLayerStore((s) => s.isolate);
  const showGenes = useLayerStore((s) => s.showGenes);
  const showBubbles = useLayerStore((s) => s.showBubbles);
  const showDiversity = useLayerStore((s) => s.showDiversity);
  const showLegend = useLayerStore((s) => s.showLegend);
  const showMinimap = useLayerStore((s) => s.showMinimap);
  const setGhosts = useLayerStore((s) => s.setGhosts);
  const setIsolate = useLayerStore((s) => s.setIsolate);
  const setShowGenes = useLayerStore((s) => s.setShowGenes);
  const setShowBubbles = useLayerStore((s) => s.setShowBubbles);
  const setShowDiversity = useLayerStore((s) => s.setShowDiversity);
  const setShowLegend = useLayerStore((s) => s.setShowLegend);
  const setShowMinimap = useLayerStore((s) => s.setShowMinimap);

  const toggles: { key: string; on: boolean; set: (v: boolean) => void; zh: string; en: string }[] = [
    { key: "ghosts", on: ghosts, set: setGhosts, zh: t(BENCH.ghosts), en: t(BENCH.ghosts) },
    { key: "isolate", on: isolate, set: setIsolate, zh: t(BENCH.isolate), en: t(BENCH.isolate) },
    { key: "genes", on: showGenes, set: setShowGenes, zh: "基因轨", en: "Gene track" },
    { key: "bubbles", on: showBubbles, set: setShowBubbles, zh: "气泡轨", en: "Bubble track" },
    { key: "diversity", on: showDiversity, set: setShowDiversity, zh: "多样性轨", en: "Diversity track" },
    { key: "legend", on: showLegend, set: setShowLegend, zh: "图例", en: "Legend" },
    { key: "minimap", on: showMinimap, set: setShowMinimap, zh: "小地图", en: "Minimap" },
  ];

  return (
    <div className="wb-side__stack" data-block="zoom">
      <div className="wb-color-list" role="radiogroup" aria-label={lang === "zh" ? "着色" : "Color by"}>
        {COLORS.map((item) => {
          const disabled = Boolean(disableReason[item.key]);
          const checked = activeColor === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="radio"
              className={checked ? "wb-color-row is-on" : "wb-color-row"}
              data-color={item.key}
              aria-checked={checked}
              disabled={disabled}
              title={disableReason[item.key]}
              onClick={() => {
                if (!disabled && isColorMode(item.key)) setColor(item.key);
              }}
            >
              <span className="wb-swatch" style={{ background: SWATCH[item.key] }} aria-hidden="true" />
              <span className="wb-color-row__label">{lang === "zh" ? item.zh : item.en}</span>
            </button>
          );
        })}
      </div>
      {disableReason[color] ? <p className="wb-side__hint">{disableReason[color]}</p> : null}

      <div className="wb-side__rule" />

      <ul className="wb-toggle-list">
        {toggles.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              className={item.on ? "wb-toggle is-on" : "wb-toggle"}
              data-toggle={item.key}
              aria-pressed={item.on}
              onClick={() => {
                item.set(!item.on);
                const name = lang === "zh" ? item.zh : item.en;
                const state = !item.on ? (lang === "zh" ? "开" : "on") : lang === "zh" ? "关" : "off";
                const need =
                  !item.on && item.key === "ghosts"
                    ? lang === "zh" ? "（只在「管道」布局里画出来）" : " (drawn in the tube layout only)"
                    : !item.on && item.key === "isolate"
                      ? lang === "zh" ? "（先选节点或做对照才看得出）" : " (pick a node or compare first)"
                      : "";
                toast(lang === "zh" ? `${name}：${state}${need}` : `${name}: ${state}${need}`);
              }}
            >
              <span className="wb-toggle__knob" aria-hidden="true" />
              {lang === "zh" ? item.zh : item.en}
            </button>
          </li>
        ))}
      </ul>

      <div className="wb-side__rule" />

      <Pills
        legend={lang === "zh" ? "级别" : "Zoom"}
        value={zoom}
        onChange={(level) => applyLevel(level)}
        options={[
          { key: "overview", label: lang === "zh" ? "总览" : "Overview" },
          { key: "chain", label: lang === "zh" ? "链" : "Chain" },
          { key: "bubble", label: lang === "zh" ? "气泡" : "Bubble" },
          { key: "node", label: lang === "zh" ? "节点" : "Node" },
        ]}
      />

      <div className="wb-legend-card">
        <span className="wb-swatch wb-swatch--lg" style={{ background: SWATCH[activeColor] }} aria-hidden="true" />
        <p>{lang === "zh" ? LEGEND[activeColor].zh : LEGEND[activeColor].en}</p>
      </div>
    </div>
  );
}
