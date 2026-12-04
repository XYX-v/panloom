import { HERO } from "../content/copy";
import { AppLink } from "./AppLink";
import { PATHS } from "./paths";
import { useTrial } from "./trial";

export function Hero() {
  const { t, startTrial, skipTrial } = useTrial();

  return (
    <header className="hero" id="top">
      <div className="wrap">
        <p className="hero__kicker">{t(HERO.kicker)}</p>
        <h1>{t(HERO.title)}</h1>
        <p className="hero__lead">{t(HERO.lead)}</p>
        <div className="hero__cta">
          <AppLink className="btn" to={PATHS.look} onClick={startTrial} id="cover-start">
            {t(HERO.start)}
          </AppLink>
          <AppLink className="btn-link" to={PATHS.results} onClick={skipTrial}>
            {t(HERO.skip)}
          </AppLink>
        </div>
      </div>
    </header>
  );
}
