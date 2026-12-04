import { HERO } from "../content/copy";
import { AppLink } from "./AppLink";
import { CoverField } from "./CoverField";
import { PATHS } from "./paths";
import { useTrial } from "./trial";

export function Hero() {
  const { t, startTrial, skipTrial } = useTrial();

  return (
    <header className="hero" id="top">
      <CoverField />
      <div className="wrap hero__copy">
        <p className="hero__kicker">{t(HERO.kicker)}</p>
        <h1>{t(HERO.title)}</h1>
        <p className="hero__lead">{t(HERO.lead)}</p>
        <div className="hero__cta">
          <AppLink className="btn btn--cover" to={PATHS.look} onClick={startTrial} id="cover-start">
            {t(HERO.start)}
          </AppLink>
          <AppLink className="btn-link btn-link--cover" to={PATHS.results} onClick={skipTrial}>
            {t(HERO.skip)}
          </AppLink>
        </div>
      </div>
    </header>
  );
}
