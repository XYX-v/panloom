import type { RefObject } from "react";
import { useEffect, useMemo, useState } from "react";
import type { PanelId, RegionId, Theme } from "../app/prefs";
import { REGIONS } from "../app/prefs";
import type { Lang } from "../content/copy";
import { BENCH } from "../content/copy";
import type { SearchHit, SearchKind } from "../model/search";
import { Icon, type IconName } from "./ui/Icon";
import { Kbd } from "./ui/Kbd";
import { MenuButton, type MenuItem } from "./ui/Menu";
import { Tabs } from "./ui/Tabs";

type TFn = (text: Record<Lang, string>) => string;

const RECENT_KEY = "panloom.bench.recent";
const MAX_RECENT = 8;

export interface RegionOption {
  id: RegionId;
  label: string;
  coords: string;
  stats?: string;
}

const HIT_ICON: Record<SearchKind, IconName> = {
  gene: "flag",
  node: "target",
  hap: "dna",
  pos: "search",
};

const HIT_GROUP: Record<SearchKind, { zh: string; en: string }> = {
  gene: { zh: "基因", en: "Genes" },
  node: { zh: "节点", en: "Nodes" },
  hap: { zh: "单倍型", en: "Haplotypes" },
  pos: { zh: "坐标", en: "Coordinates" },
};

function searchPlaceholder(lang: Lang, examples: readonly SearchHit[]): string {
  const sample = examples.map((hit) => hit.label).slice(0, 3).join(lang === "zh" ? "、" : ", ");
  if (lang === "zh") return sample ? `搜基因、节点、单倍型或坐标，如 ${sample}` : "搜基因、节点、单倍型或坐标";
  return sample ? `Search gene, node, haplotype, or coord — ${sample}` : "Search gene, node, haplotype, or coord";
}

const WORKFLOW_ICON: Record<PanelId, IconName> = {
  look: "layers",
  impute: "grid",
  audit: "shield",
  results: "model",
};

function readRecent(): SearchHit[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SearchHit[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function pushRecent(hit: SearchHit): void {
  if (typeof window === "undefined") return;
  const next = [hit, ...readRecent().filter((item) => !(item.kind === hit.kind && item.id === hit.id))].slice(0, MAX_RECENT);
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage blocked */
  }
}

function groupHits(hits: SearchHit[]): { kind: SearchKind; items: SearchHit[] }[] {
  const order: SearchKind[] = ["gene", "node", "hap", "pos"];
  return order
    .map((kind) => ({ kind, items: hits.filter((hit) => hit.kind === kind) }))
    .filter((group) => group.items.length);
}

export function TopBar({
  lang,
  theme,
  t,
  panel,
  titles,
  region,
  regionItems,
  query,
  searchRef,
  searchOpen,
  hits,
  searchExamples = [],
  keepRecent,
  playing,
  sideOpen,
  inspectorOpen,
  setQuery,
  setSearchOpen,
  jumpHit,
  jumpQuery,
  startPlay,
  stopPlay,
  resetAll,
  copyView,
  setLang,
  setTheme,
  setHelp,
  onWorkflow,
  changeRegion,
  exportPng,
  exportSvg,
  exportCsv,
  exportSession,
  exportCmd,
  onToggleSide,
  onToggleInspector,
  onHome,
  emptyActions = [],
}: {
  lang: Lang;
  theme: Theme;
  t: TFn;
  panel: PanelId;
  titles: Record<PanelId, string>;
  region: RegionId;
  regionItems: RegionOption[];
  query: string;
  searchRef: RefObject<HTMLInputElement | null>;
  searchOpen: boolean;
  hits: SearchHit[];
  searchExamples?: readonly SearchHit[];
  keepRecent?: (hit: SearchHit) => boolean;
  playing: boolean;
  sideOpen: boolean;
  inspectorOpen: boolean;
  setQuery: (value: string) => void;
  setSearchOpen: (open: boolean) => void;
  jumpHit: (hit: SearchHit) => void;
  jumpQuery: (q: string) => void;
  startPlay: () => void;
  stopPlay: () => void;
  resetAll: () => void;
  copyView: () => void;
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
  setHelp: (open: boolean) => void;
  onWorkflow: (panel: PanelId) => void;
  changeRegion: (id: RegionId) => void;
  exportPng: () => void;
  exportSvg: () => void;
  exportCsv: () => void;
  exportSession: () => void;
  exportCmd: () => void;
  onToggleSide: () => void;
  onToggleInspector: () => void;
  onHome: () => void;
  /** Offered when a search finds nothing here, e.g. the gene lives in another region. */
  emptyActions?: { label: string; onClick: () => void }[];
}) {
  const current = regionItems.find((item) => item.id === region);
  const compact = typeof window !== "undefined" && window.innerWidth < 1200;
  const regionLabel = current
    ? compact
      ? current.label
      : `${current.label} · ${current.coords}`
    : (REGIONS.find((item) => item.id === region)?.[lang] ?? region.toUpperCase());
  const placeholder = searchPlaceholder(lang, searchExamples);

  const regionMenu: MenuItem[] = regionItems.map((item) => ({
    key: item.id,
    label: item.label,
    hint: item.coords,
    onSelect: () => changeRegion(item.id),
  }));

  const exportMenu: MenuItem[] = [
    { key: "png", label: "PNG", icon: "download", onSelect: exportPng },
    { key: "svg", label: "SVG", icon: "download", onSelect: exportSvg },
    { key: "csv", label: "CSV", icon: "download", onSelect: exportCsv },
    {
      key: "session",
      label: lang === "zh" ? "会话包" : "Session pack",
      icon: "download",
      onSelect: exportSession,
    },
    {
      key: "cmd",
      label: lang === "zh" ? "复制 eval-m2 命令" : "Copy eval-m2 command",
      icon: "copy",
      onSelect: exportCmd,
    },
  ];

  const overflowMenu: MenuItem[] = [
    { key: "look", label: titles.look, onSelect: () => onWorkflow("look") },
    { key: "impute", label: titles.impute, onSelect: () => onWorkflow("impute") },
    { key: "audit", label: titles.audit, onSelect: () => onWorkflow("audit") },
    { key: "results", label: titles.results, onSelect: () => onWorkflow("results") },
    {
      key: "detail",
      label: inspectorOpen ? (lang === "zh" ? "收起详情" : "Hide inspector") : lang === "zh" ? "详情" : "Inspector",
      onSelect: onToggleInspector,
    },
    { key: "share", label: lang === "zh" ? "分享" : "Share", icon: "share", onSelect: () => void copyView() },
    ...exportMenu,
    { key: "help", label: t(BENCH.help), icon: "help", onSelect: () => setHelp(true) },
    { key: "lang", label: lang === "zh" ? "切换为英文" : "Switch to Chinese", icon: "globe", onSelect: () => setLang(lang === "zh" ? "en" : "zh") },
    { key: "theme", label: lang === "zh" ? "切换明暗主题" : "Toggle colour theme", icon: theme === "light" ? "moon" : "sun", onSelect: () => setTheme(theme === "light" ? "dark" : "light") },
    { key: "reset", label: t(BENCH.reset), icon: "undo", onSelect: resetAll },
  ];

  const recent = useMemo(() => {
    if (!searchOpen || query.trim()) return [];
    const items = readRecent();
    return keepRecent ? items.filter(keepRecent) : items;
  }, [searchOpen, query, keepRecent]);
  const grouped = groupHits(hits);
  const showList = searchOpen;

  function pick(hit: SearchHit) {
    pushRecent(hit);
    if (hit.kind === "pos" && hit.id.includes(":")) jumpQuery(hit.label);
    else jumpHit(hit);
  }

  const flat = query.trim() ? grouped.flatMap((group) => group.items) : [...recent, ...searchExamples];
  const [cursor, setCursor] = useState(0);
  useEffect(() => setCursor(0), [query, searchOpen]);
  useEffect(() => {
    const close = () => setSearchOpen(false);
    window.addEventListener("panloom-dismiss", close);
    return () => window.removeEventListener("panloom-dismiss", close);
  }, []);
  const active = flat.length ? Math.min(cursor, flat.length - 1) : -1;
  const isActive = (hit: SearchHit) => (flat[active] === hit ? "is-active" : undefined);

  function openSearch() {
    setSearchOpen(true);
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }

  return (
    <header className="bench__top">
      <button
        type="button"
        className="wb-icon-btn bench__side-toggle"
        aria-pressed={sideOpen}
        aria-label={sideOpen ? (lang === "zh" ? "收起左栏" : "Collapse sidebar") : lang === "zh" ? "展开左栏" : "Expand sidebar"}
        title={sideOpen ? (lang === "zh" ? "收起左栏" : "Collapse sidebar") : lang === "zh" ? "展开左栏" : "Expand sidebar"}
        onClick={onToggleSide}
      >
        <Icon name="panel-left" />
      </button>
      <button
        type="button"
        className="wordmark"
        data-surface="home"
        aria-label={lang === "zh" ? "PanLoom 开始页" : "PanLoom start page"}
        title={lang === "zh" ? "开始页：选一个任务" : "Start page: pick a task"}
        onClick={onHome}
      >
        <span className="wordmark__mark">P</span>
        <span className="wordmark__full">
          Pan<em>Loom</em>
        </span>
      </button>
      <div className="bench__region" data-guide="region">
        <MenuButton label={regionLabel} icon="database" items={regionMenu} />
      </div>
      <button
        type="button"
        className="wb-icon-btn omnibox__launch"
        aria-label={placeholder}
        title={placeholder}
        onClick={openSearch}
      >
        <Icon name="search" />
      </button>
      <div className={searchOpen ? "omnibox is-open" : "omnibox"} data-guide="search">
        <div className="omnibox__field">
          <Icon name="search" size={16} />
          <input
            ref={searchRef}
            data-surface="search"
            value={query}
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(event) => {
              setQuery(event.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() =>
              window.setTimeout(() => {
                if (document.activeElement === searchRef.current) return;
                // Next takes focus before the click. Closing the list here leaves the old hole on screen.
                const guide = document.querySelector("[data-surface=guide]");
                if (guide?.getAttribute("data-guide-step") === "search" && guide.getAttribute("data-guide-look") === "1") return;
                setSearchOpen(false);
              }, 120)
            }
            onKeyDown={(event) => {
              if ((event.key === "ArrowDown" || event.key === "ArrowUp") && flat.length) {
                event.preventDefault();
                setSearchOpen(true);
                const step = event.key === "ArrowDown" ? 1 : -1;
                setCursor((active + step + flat.length) % flat.length);
              }
              if (event.key === "Enter" && flat[active]) {
                event.preventDefault();
                pick(flat[active]);
              }
              if (event.key === "Escape") {
                setSearchOpen(false);
                searchRef.current?.blur();
              }
            }}
          />
          <span className="omnibox__hint">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </span>
        </div>
        {showList ? (
          <ul className="search__list" data-surface="search-list">
            {query.trim() && hits.length === 0 ? (
              <li className="search__empty" data-surface="search-empty">
                {lang === "zh" ? `当前区段没有「${query.trim()}」` : `Nothing called “${query.trim()}” in this region`}
                {emptyActions.map((action) => (
                  <button key={action.label} type="button" onMouseDown={(event) => event.preventDefault()} onClick={action.onClick}>
                    <Icon name="database" size={14} />
                    <span>{action.label}</span>
                  </button>
                ))}
              </li>
            ) : query.trim() ? (
              grouped.map((group) => (
                  <li key={group.kind}>
                    <div className="search__group">{lang === "zh" ? HIT_GROUP[group.kind].zh : HIT_GROUP[group.kind].en}</div>
                    {group.items.map((hit) => (
                      <button
                        key={`${hit.kind}-${hit.id}`}
                        type="button"
                        className={isActive(hit)}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => pick(hit)}
                      >
                        <Icon name={HIT_ICON[hit.kind]} size={14} />
                        <span className="mono">{hit.label}</span>
                        <span className="muted">{hit.hint ?? hit.kind}</span>
                      </button>
                    ))}
                  </li>
                ))
            ) : (
                  <>
                    {recent.length ? (
                      <li>
                        <div className="search__group">{lang === "zh" ? "最近" : "Recent"}</div>
                        {recent.map((hit) => (
                          <button
                            key={`recent-${hit.kind}-${hit.id}`}
                            type="button"
                            className={isActive(hit)}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => pick(hit)}
                          >
                            <Icon name={HIT_ICON[hit.kind]} size={14} />
                            <span className="mono">{hit.label}</span>
                            <span className="muted">{hit.kind}</span>
                          </button>
                        ))}
                      </li>
                    ) : null}
                    {searchExamples.length ? (
                    <li>
                      <div className="search__group">{lang === "zh" ? "跳转示例" : "Examples"}</div>
                      {searchExamples.map((hit) => (
                        <button
                          key={`ex-${hit.kind}-${hit.id}`}
                          type="button"
                          className={isActive(hit)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => pick(hit)}
                        >
                          <Icon name={HIT_ICON[hit.kind]} size={14} />
                          <span className="mono">{hit.label}</span>
                          <span className="muted">{hit.hint ?? hit.kind}</span>
                        </button>
                      ))}
                    </li>
                    ) : null}
                  </>
                )}
          </ul>
        ) : null}
      </div>
      <div className="bench__workflow" data-guide="workflow">
        <Tabs
          variant="segment"
          size="sm"
          value={panel}
          onChange={(key) => onWorkflow(key as PanelId)}
          items={[
            { key: "look", label: titles.look, icon: WORKFLOW_ICON.look },
            { key: "impute", label: titles.impute, icon: WORKFLOW_ICON.impute },
            { key: "audit", label: titles.audit, icon: WORKFLOW_ICON.audit },
            { key: "results", label: titles.results, icon: WORKFLOW_ICON.results },
          ]}
        />
      </div>
      <div className="bench__top-actions">
        <div className="bench__demo-group" data-guide="demo">
          <button
            type="button"
            className={playing ? "btn bench__play-btn is-on" : "btn bench__play-btn"}
            aria-pressed={playing}
            onClick={() => (playing ? stopPlay() : startPlay())}
          >
            <Icon name={playing ? "pause" : "play"} size={14} />
            {playing ? t(BENCH.pause) : t(BENCH.play)}
          </button>
          <button type="button" className="bench__ghost-btn bench__reset-btn" title={lang === "zh" ? "回到刚打开的样子" : "Back to how it first opened"} onClick={resetAll}>
            <Icon name="undo" size={14} />
            {t(BENCH.reset)}
          </button>
        </div>
        <div className="bench__share-group" data-guide="share">
          <button type="button" className="wb-icon-btn bench__share-btn" data-surface="copy-view" title={lang === "zh" ? "分享" : "Share"} aria-label={lang === "zh" ? "分享" : "Share"} onClick={() => void copyView()}>
            <Icon name="share" />
          </button>
          <div className="bench__export">
            <MenuButton label={lang === "zh" ? "导出" : "Export"} icon="download" align="end" items={exportMenu} />
          </div>
          <button type="button" className="wb-icon-btn bench__help-btn" aria-label={t(BENCH.help)} title={t(BENCH.help)} onClick={() => setHelp(true)}>
            <Icon name="help" />
          </button>
        </div>
        <div className="bench__pref-group" data-guide="prefs">
          <button
            type="button"
            className="wb-icon-btn bench__lang-btn"
            onClick={() => setLang(lang === "zh" ? "en" : "zh")}
            aria-pressed={lang === "en"}
            aria-label={lang === "zh" ? "切换为英文" : "Switch to Chinese"}
            title={lang === "zh" ? "切换为英文" : "Switch to Chinese"}
          >
            <Icon name="globe" size={14} />
            <span className="bench__lang-code">{lang === "zh" ? "EN" : "中"}</span>
          </button>
          <button
            type="button"
            className="wb-icon-btn bench__theme-btn"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            aria-pressed={theme === "dark"}
            aria-label={lang === "zh" ? "切换明暗主题" : "Toggle colour theme"}
            title={lang === "zh" ? "切换明暗主题" : "Toggle colour theme"}
          >
            <Icon name={theme === "light" ? "sun" : "moon"} />
            <span className="sr-only">{lang === "zh" ? "切换明暗主题" : "Toggle colour theme"}</span>
          </button>
          <button
            type="button"
            className="wb-icon-btn bench__inspect-toggle"
            aria-pressed={inspectorOpen}
            aria-label={inspectorOpen ? (lang === "zh" ? "收起详情" : "Collapse inspector") : lang === "zh" ? "展开详情" : "Expand inspector"}
            title={inspectorOpen ? (lang === "zh" ? "收起详情" : "Collapse inspector") : lang === "zh" ? "展开详情" : "Expand inspector"}
            onClick={onToggleInspector}
          >
            <Icon name="panel-right" />
          </button>
          <div className="bench__more">
            <MenuButton label={lang === "zh" ? "更多" : "More"} icon="more" align="end" compact items={overflowMenu} />
          </div>
        </div>
      </div>
    </header>
  );
}
