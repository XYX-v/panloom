import { AppLink } from "../../app/AppLink";
import { Pills } from "../../app/Explorer";
import { PATHS } from "../../app/paths";
import { hasWalks, isGraphKind, isLayoutRef, REGIONS } from "../../app/prefs";
import type { GraphKind, LayoutRef, RegionId, ZoomLevel } from "../../app/prefs";
import type { Lang } from "../../content/copy";
import { BENCH, COLOPHON } from "../../content/copy";
import { count } from "../../data/format";
import { useJson } from "../../data/useJson";

type TFn = (text: Record<Lang, string>) => string;

type RegionCat = {
  id: string;
  reference?: string;
  start?: number;
  end?: number;
  node_count?: number;
  edge_count?: number;
  path_count?: number;
  n_strains?: number;
  gbz?: { node_count: number; path_count: number };
  sv?: { node_count: number; path_count: number };
};

function coordLine(item: { reference?: string; start?: number; end?: number }): string {
  const ref = item.reference ?? "";
  const short = ref.replace(/#0#/, " ").replace(/^GRCh38 /, "GRCh38 ");
  if (item.start == null || item.end == null) return short || "—";
  return `${short || "ref"} ${count(item.start)}–${count(item.end)}`;
}

export function DataSection({
  lang,
  t,
  region,
  changeRegion,
  graphKind,
  setGraphKind,
  setSelected,
  setThread,
  setThread2,
  setZoom,
  layoutRef,
  setLayoutRef,
  canSwitchRef,
  graphStats,
  hapCount,
  siteCount,
}: {
  lang: Lang;
  t: TFn;
  region: RegionId;
  changeRegion: (next: RegionId) => void;
  graphKind: GraphKind;
  setGraphKind: (kind: GraphKind) => void;
  setSelected: (id: string | null) => void;
  setThread: (id: string | null) => void;
  setThread2: (id: string | null) => void;
  setZoom: (level: ZoomLevel) => void;
  layoutRef: LayoutRef;
  setLayoutRef: (ref: LayoutRef) => void;
  canSwitchRef: boolean;
  graphStats: {
    nodes?: number;
    edges?: number;
    paths?: number;
    reference?: string;
    start?: number;
    end?: number;
  };
  hapCount: number;
  siteCount: number;
}) {
  const catalog = useJson<{ note?: string; regions?: RegionCat[] }>("api/regions.json", true);
  const usingGbz = region !== "ecoli" && graphKind === "gbz" && hasWalks(region);
  const provenance = region === "ecoli" ? t(BENCH.pathNoteEcoli) : usingGbz ? t(BENCH.pathNoteGbz) : t(BENCH.pathNote);

  return (
    <div className="wb-side__stack" data-block="region">
      <label className="wb-field">
        <span className="wb-field__label">{lang === "zh" ? "区段" : "Region"}</span>
        <select className="wb-side__select" value={region} onChange={(event) => changeRegion(event.target.value as RegionId)}>
          {REGIONS.map((item) => (
            <option key={item.id} value={item.id}>
              {lang === "zh" ? item.zh : item.en}
            </option>
          ))}
        </select>
      </label>

      {region !== "ecoli" && hasWalks(region) ? (
        <div>
          <Pills
            legend={lang === "zh" ? "图" : "Graph"}
            value={graphKind}
            onChange={(next) => {
              if (isGraphKind(next)) {
                setGraphKind(next);
                setSelected(null);
                setThread(null);
                setThread2(null);
                setZoom("overview");
              }
            }}
            options={[
              { key: "gbz", label: t(BENCH.graphGbz) },
              { key: "sv", label: t(BENCH.graphSv) },
            ]}
          />
          <p className="wb-side__hint">
            {graphKind === "gbz"
              ? lang === "zh"
                ? "GBZ：真实 GBWT 走法窗口。"
                : "GBZ: real GBWT walk window."
              : lang === "zh"
                ? "SV：气泡成员示意，不是 walk。"
                : "SV: bubble-member schematic, not a walk."}
          </p>
        </div>
      ) : null}

      <div>
        <Pills
          legend={t(BENCH.layoutRef)}
          value={layoutRef}
          onChange={(next) => {
            if (isLayoutRef(next) && canSwitchRef) setLayoutRef(next);
          }}
          options={[
            {
              key: "GRCh38",
              label: "GRCh38",
              disabled: !canSwitchRef && layoutRef !== "GRCh38",
              title: canSwitchRef ? undefined : lang === "zh" ? "path_names 没有第二条参考" : "path_names has no second reference",
            },
            {
              key: "CHM13",
              label: "CHM13",
              disabled: !canSwitchRef && layoutRef !== "CHM13",
              title: canSwitchRef ? undefined : lang === "zh" ? "path_names 没有第二条参考" : "path_names has no second reference",
            },
          ]}
        />
      </div>

      <dl className="wb-facts">
        <div>
          <dt>{lang === "zh" ? "节点" : "Nodes"}</dt>
          <dd className="mono">{count(graphStats.nodes)}</dd>
        </div>
        <div>
          <dt>{lang === "zh" ? "边" : "Edges"}</dt>
          <dd className="mono">{count(graphStats.edges)}</dd>
        </div>
        <div>
          <dt>{lang === "zh" ? "路径" : "Paths"}</dt>
          <dd className="mono">{count(graphStats.paths)}</dd>
        </div>
        <div>
          <dt>{lang === "zh" ? "单倍型" : "Haps"}</dt>
          <dd className="mono">{count(hapCount)}</dd>
        </div>
        <div>
          <dt>{lang === "zh" ? "位点" : "Sites"}</dt>
          <dd className="mono">{count(siteCount)}</dd>
        </div>
      </dl>

      <p className="wb-side__hint">{provenance}</p>
      <p className="wb-side__hint">{lang === "zh" ? COLOPHON.body.zh : COLOPHON.body.en}</p>
      <AppLink className="wb-side__btn" to={PATHS.data}>
        {lang === "zh" ? "打开数据页" : "Open data page"}
      </AppLink>

      <ul className="wb-region-cards">
        {REGIONS.map((item) => {
          const cat = catalog.data?.regions?.find((row) => row.id === item.id);
          const nodes = item.id === region && graphStats.nodes != null ? graphStats.nodes : (cat?.gbz?.node_count || cat?.node_count);
          const paths = item.id === region && graphStats.paths != null ? graphStats.paths : (cat?.gbz?.path_count ?? cat?.path_count);
          const haps = item.id === region && hapCount ? hapCount : undefined;
          return (
            <li key={item.id}>
              <button
                type="button"
                className={item.id === region ? "wb-region-card is-on" : "wb-region-card"}
                onClick={() => changeRegion(item.id)}
              >
                <span className="wb-region-card__name">{lang === "zh" ? item.zh : item.en}</span>
                <span className="wb-region-card__coord mono">{cat ? coordLine(cat) : item.id}</span>
                <span className="wb-region-card__stats mono">
                  {nodes != null ? `${count(nodes)} ${lang === "zh" ? "节点" : "nodes"}` : "—"}
                  {paths != null ? ` · ${count(paths)} ${lang === "zh" ? "路径" : "paths"}` : ""}
                  {haps != null ? ` · ${count(haps)} ${lang === "zh" ? "单倍型" : "haps"}` : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
