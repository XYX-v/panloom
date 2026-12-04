import { HERO } from "../content/copy";
import { useTrial } from "./trial";

export function Hero() {
  const { t, lang, startTrial, skipTrial } = useTrial();
  const steps = [
    { n: "1", href: "#task-graph", label: t(HERO.step1) },
    { n: "2", href: "#task-impute", label: t(HERO.step2) },
    { n: "3", href: "#task-audit", label: t(HERO.step3) },
  ];

  return (
    <header className="hero" id="top">
      <div className="wrap">
        <h1>{t(HERO.title)}</h1>
        <p className="hero__lead">{t(HERO.lead)}</p>
        <ol className="hero__steps">
          {steps.map((step) => (
            <li key={step.href}>
              <a href={step.href} onClick={startTrial}>
                <span>{step.n}</span>
                {step.label}
              </a>
            </li>
          ))}
        </ol>
        <div className="hero__cta">
          <a className="btn" href="#task-graph" onClick={startTrial}>
            {t(HERO.start)}
          </a>
          <a className="btn-link" href="#results" onClick={skipTrial}>
            {t(HERO.skip)}
          </a>
        </div>
        <p className="hint" style={{ marginTop: 16 }}>
          {lang === "zh"
            ? "真实 C4 / MHC / AMY1 / LPA / KIR / E. coli 图在下面的 Explorer 里，不放在标题背后当底纹。"
            : "The real C4 / MHC / AMY1 / LPA / KIR / E. coli graphs live in the explorer below, not as a hero texture."}
        </p>
      </div>
    </header>
  );
}
