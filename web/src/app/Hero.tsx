import { C4Graph } from "../charts/C4Graph";
import type { RegionGraph } from "../charts/C4Graph";
import { useJson } from "../data/useJson";
import { HERO } from "../content/chapters";
import { useI18n } from "./i18n";

export function Hero() {
  const { t, lang } = useI18n();
  const { data, error } = useJson<RegionGraph>("regions/c4.json");

  return (
    <header className="hero" id="top">
      <div className="hero__type wrap">
        <p className="hero__eyebrow mono">
          C4 · chr6 · GRCh38 · {lang === "zh" ? "人类补体 C4 区域" : "human complement C4"}
        </p>
        <h1>{t(HERO.title)}</h1>
        <p className="hero__lead">{t(HERO.lead)}</p>
      </div>

      <div className="hero__plate">
        {data ? (
          <C4Graph graph={data} />
        ) : (
          <div className="plate plate--empty mono">
            {error ? `regions/c4.json — ${error}` : "loading regions/c4.json …"}
          </div>
        )}
      </div>
    </header>
  );
}
