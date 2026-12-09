import type { RefObject } from "react";
import { AppLink } from "../app/AppLink";
import { PATHS } from "../app/paths";
import type { PanelId, Theme } from "../app/prefs";
import type { Lang } from "../content/copy";
import { BENCH, NAV } from "../content/copy";
import type { SearchHit } from "../model/search";

type TFn = (text: Record<Lang, string>) => string;

export function TopBar({
  lang,
  theme,
  t,
  panel,
  titles,
  levelLabel,
  coords,
  query,
  searchRef,
  searchOpen,
  hits,
  playing,
  copiedView,
  caseOpen,
  setQuery,
  setSearchOpen,
  jumpHit,
  startPlay,
  stopPlay,
  resetAll,
  copyView,
  setCaseOpen,
  setLang,
  setTheme,
  setHelp,
}: {
  lang: Lang;
  theme: Theme;
  t: TFn;
  panel: PanelId;
  titles: Record<PanelId, string>;
  levelLabel: string;
  coords: string;
  query: string;
  searchRef: RefObject<HTMLInputElement | null>;
  searchOpen: boolean;
  hits: SearchHit[];
  playing: boolean;
  copiedView: boolean;
  caseOpen: boolean;
  setQuery: (value: string) => void;
  setSearchOpen: (open: boolean) => void;
  jumpHit: (hit: SearchHit) => void;
  startPlay: () => void;
  stopPlay: () => void;
  resetAll: () => void;
  copyView: () => void;
  setCaseOpen: (open: boolean) => void;
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
  setHelp: (open: boolean) => void;
}) {
  return (
    <header className="bench__top">
      <AppLink className="wordmark" to={PATHS.cover}>
        Pan<em>Loom</em>
      </AppLink>
      <div className="search">
        <input
          ref={searchRef}
          data-surface="search"
          value={query}
          placeholder={t(BENCH.search)}
          aria-label={t(BENCH.search)}
          onChange={(event) => {
            setQuery(event.target.value);
            setSearchOpen(true);
          }}
          onFocus={() => setSearchOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && hits[0]) {
              event.preventDefault();
              jumpHit(hits[0]);
            }
            if (event.key === "Escape") {
              setSearchOpen(false);
              searchRef.current?.blur();
            }
          }}
        />
        {searchOpen && query.trim() && hits.length ? (
          <ul className="search__list" data-surface="search-list">
            {hits.map((hit) => (
              <li key={`${hit.kind}-${hit.id}`}>
                <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => jumpHit(hit)}>
                  <span className="mono">{hit.label}</span>
                  <span className="muted">{hit.kind}{hit.hint ? ` · ${hit.hint}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p className="bench__title">
        <strong>{titles[panel]}</strong>
        <span className="mono">
          {levelLabel} · {coords}
        </span>
      </p>
      <div className="bench__play">
        <button type="button" className={playing ? "btn is-on" : "btn"} aria-pressed={playing} onClick={() => (playing ? stopPlay() : startPlay())}>
          {t(BENCH.play)}
        </button>
        <button type="button" className="btn btn--quiet" onClick={resetAll}>
          {t(BENCH.reset)}
        </button>
        <button type="button" className="btn btn--quiet" data-surface="copy-view" onClick={() => void copyView()}>
          {copiedView ? t(BENCH.copiedView) : t(BENCH.copyView)}
        </button>
      </div>
      <div className="toggles">
        {!caseOpen ? (
          <button type="button" className="toggle" data-surface="case-toggle" onClick={() => setCaseOpen(true)}>
            {t(BENCH.caseShow)}
          </button>
        ) : null}
        <button type="button" className="toggle" onClick={() => setHelp(true)}>
          {t(BENCH.help)}
        </button>
        <AppLink className="toggle" to={PATHS.data}>
          {t(NAV.data)}
        </AppLink>
        <button type="button" className="toggle" onClick={() => setLang(lang === "zh" ? "en" : "zh")} aria-pressed={lang === "en"} aria-label={lang === "zh" ? "切换为英文" : "Switch to Chinese"}>
          {lang === "zh" ? "中 / EN" : "EN / 中"}
        </button>
        <button type="button" className="toggle" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-pressed={theme === "dark"} aria-label={lang === "zh" ? "切换明暗主题" : "Toggle colour theme"}>
          {theme === "light" ? (lang === "zh" ? "浅色" : "Light") : lang === "zh" ? "深色" : "Dark"}
        </button>
      </div>
    </header>
  );
}
