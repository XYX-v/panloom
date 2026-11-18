import { REGIONS } from "../model/catalog";
import { COLOR_MODES, type ColorMode } from "../model/logic";
import type { MessageKey } from "../model/messages";
import { IconStar } from "./icons";
import { useUi } from "./useUi";

const colorKey: Record<ColorMode, MessageKey> = {
  frequency: "color.frequency",
  bubble: "color.bubble",
  gene: "color.gene",
  repeat: "color.repeat",
  reconcile: "color.reconcile",
  blind: "color.blind",
};

const hintKey: Record<ColorMode, MessageKey> = {
  frequency: "colorHint.frequency",
  bubble: "colorHint.bubble",
  gene: "colorHint.gene",
  repeat: "colorHint.repeat",
  reconcile: "colorHint.reconcile",
  blind: "colorHint.blind",
};

export function LeftRail() {
  const { state, vm, tr, dispatch } = useUi();
  if (!state.layout.leftOpen) {
    return (
      <div className="slim">
        <button type="button" className="icon-btn" aria-label={`${tr("expand")} ${tr("leftRail")}`} onClick={() => dispatch({ type: "toggleLeft" })}>
          ›
        </button>
        <span>{tr("leftRail")}</span>
      </div>
    );
  }
  return (
    <aside className="rail" aria-label={tr("leftRail")}>
      <div className="rail-h">
        <strong>{tr("catalog")}</strong>
        <button type="button" className="icon-btn" style={{ marginLeft: "auto" }} aria-label={`${tr("collapse")} ${tr("leftRail")}`} onClick={() => dispatch({ type: "toggleLeft" })}>
          ‹
        </button>
      </div>
      <div className="rail-scroll">
        <section className="section stack">
          <h2>{tr("catalog")}</h2>
          <input
            id="catalog-search"
            value={state.query}
            placeholder={tr("searchPlaceholder")}
            onChange={(event) => dispatch({ type: "setQuery", query: event.target.value })}
            aria-label={tr("searchPlaceholder")}
          />
          {vm.filtered.map((region) => {
            const on = state.favorites.includes(region.id);
            return (
              <div key={region.id} className={state.selectedRegionId === region.id ? "region is-on" : "region"}>
                <button type="button" className="region-main" data-region={region.id} aria-current={state.selectedRegionId === region.id} onClick={() => dispatch({ type: "selectRegion", id: region.id })}>
                  <span className="region-symbol">{region.symbol}</span>
                  <span className="region-meta">{region.chrom} · {tr("notExtracted")}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-pressed={on}
                  aria-label={on ? tr("unstar") : tr("star")}
                  onClick={() => dispatch({ type: "toggleFavorite", id: region.id })}
                >
                  <IconStar filled={on} />
                </button>
              </div>
            );
          })}
        </section>
        <section className="section">
          <h2>{tr("favorites")}</h2>
          {vm.favoriteRegions.length === 0 ? <p>{tr("favoritesEmpty")}</p> : (
            <div className="stack">
              {vm.favoriteRegions.map((region) => (
                <button key={region.id} type="button" className="btn-quiet" onClick={() => dispatch({ type: "selectRegion", id: region.id })}>
                  {region.symbol}
                </button>
              ))}
            </div>
          )}
        </section>
        <section className="section">
          <h2>{tr("haplotypes")}</h2>
          <p>{tr("haplotypesEmpty")}</p>
          <input disabled placeholder={tr("hapSearch")} aria-label={tr("hapSearch")} />
          <label className="hint">
            {tr("groupBy")}
            <select disabled aria-label={tr("groupBy")} title={tr("groupUnavailable")}>
              <option>{tr("groupUnavailable")}</option>
            </select>
          </label>
        </section>
        <section className="section">
          <h2>{tr("layers")}</h2>
          <fieldset className="stack" style={{ border: 0, margin: 0, padding: 0 }}>
            <legend className="sr-only">{tr("layers")}</legend>
            {COLOR_MODES.map((mode) => (
              <label key={mode} className="choice">
                <input
                  type="radio"
                  name="color-mode"
                  checked={state.colorMode === mode}
                  onChange={() => dispatch({ type: "setColorMode", mode })}
                />
                <span>{tr(colorKey[mode])}</span>
              </label>
            ))}
          </fieldset>
          <p>{tr(hintKey[state.colorMode])}</p>
        </section>
        <section className="section">
          <h2>{tr("filters")}</h2>
          <p id="filter-note">{tr("filtersUnavailable")}</p>
          {(["filterRepeat", "filterGene", "filterComplex"] as const).map((key) => (
            <label key={key} className="choice">
              <input type="checkbox" disabled aria-describedby="filter-note" />
              <span>{tr(key)}</span>
            </label>
          ))}
        </section>
        <section className="section stack">
          <h2>{tr("notes")}</h2>
          <textarea
            className="notes"
            value={state.notes}
            placeholder={tr("notesPlaceholder")}
            aria-label={tr("notes")}
            onChange={(event) => dispatch({ type: "setNotes", notes: event.target.value })}
          />
        </section>
        <p className="hint">{REGIONS.length ? tr("fromConfig") : null}</p>
      </div>
    </aside>
  );
}
