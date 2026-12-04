import { C4Graph } from "../charts/C4Graph";
import type { RegionGraph } from "../charts/C4Graph";
import { HERO } from "../content/copy";
import { useJson } from "../data/useJson";
import { useI18n } from "./i18n";

export function Hero() {
  const { t, lang } = useI18n();
  const { data, error } = useJson<RegionGraph>("regions/c4.json");

  return (
    <header className="hero" id="top">
      <div className="hero__type wrap">
        <p className="hero__kicker mono">{t(HERO.kicker)}</p>
        <h1>{t(HERO.title)}</h1>
        <p className="hero__lead">{t(HERO.lead)}</p>
        <div className="hero__cta">
          <a className="btn" href="#task-graph">
            {t(HERO.start)}
          </a>
          <a className="btn-link" href="#results-m2">
            {t(HERO.skip)}
          </a>
        </div>
      </div>
      <div className="hero__plate">
        {data ? (
          <C4Graph graph={data} lang={lang} />
        ) : (
          <div className="plate plate--empty mono">{error ? `regions/c4.json — ${error}` : "loading regions/c4.json …"}</div>
        )}
      </div>
    </header>
  );
}
