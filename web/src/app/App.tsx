import { useCallback, useEffect, useMemo, useState } from "react";
import { COLOPHON, NAV } from "../content/copy";
import type { Lang } from "../content/copy";
import { I18nContext } from "./i18n";
import { Data } from "./Data";
import { Hero } from "./Hero";
import { Results } from "./Results";
import { TaskA } from "./TaskA";
import { TaskB } from "./TaskB";
import { TaskC } from "./TaskC";
import { TrialContext } from "./trial";
import { readQuery, writeQuery } from "./prefs";
import type { MaskPct, MethodKey, RegionId, Theme, TrialStep } from "./prefs";

const STEPS: { id: TrialStep; href: string; nav: keyof typeof NAV }[] = [
  { id: "graph", href: "#task-graph", nav: "graph" },
  { id: "impute", href: "#task-impute", nav: "impute" },
  { id: "audit", href: "#task-audit", nav: "audit" },
];

export function App() {
  const initial = useMemo(readQuery, []);
  const [lang, setLang] = useState<Lang>(initial.lang);
  const [theme, setTheme] = useState<Theme>(initial.theme);
  const [region, setRegion] = useState<RegionId>(initial.region);
  const [method, setMethod] = useState<MethodKey>(initial.method);
  const [mask, setMask] = useState<MaskPct>(initial.mask);
  const [started, setStarted] = useState(false);
  const [now, setNow] = useState<TrialStep | null>(null);
  const [done, setDone] = useState<Record<TrialStep, boolean>>({ graph: false, impute: false, audit: false });

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === "en" ? "en" : "zh-CN";
    root.dataset.theme = theme;
    writeQuery({ region, method, mask, lang, theme });
  }, [lang, theme, region, method, mask]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      document.documentElement.dataset.motion = media.matches ? "off" : "on";
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  const t = useCallback((text: Record<Lang, string>) => text[lang], [lang]);
  const i18n = useMemo(() => ({ lang, setLang, t }), [lang, t]);

  const startTrial = useCallback(() => {
    setStarted(true);
    setNow("graph");
  }, []);

  const skipTrial = useCallback(() => {
    setStarted(false);
    setNow(null);
  }, []);

  const markDone = useCallback((step: TrialStep) => {
    setDone((prev) => ({ ...prev, [step]: true }));
    setStarted(true);
    setNow(step);
  }, []);

  const trial = useMemo(
    () => ({
      lang,
      theme,
      region,
      method,
      mask,
      setLang,
      setTheme,
      setRegion,
      setMethod,
      setMask,
      started,
      now,
      done,
      startTrial,
      skipTrial,
      markDone,
      t,
    }),
    [lang, theme, region, method, mask, started, now, done, startTrial, skipTrial, markDone, t],
  );

  const links = [
    { href: "#task-graph", label: t(NAV.graph) },
    { href: "#task-impute", label: t(NAV.impute) },
    { href: "#task-audit", label: t(NAV.audit) },
    { href: "#results", label: t(NAV.results) },
    { href: "#data", label: t(NAV.data) },
  ];

  return (
    <I18nContext.Provider value={i18n}>
      <TrialContext.Provider value={trial}>
        <a className="skip-link" href="#task-graph">
          {lang === "zh" ? "跳到试用" : "Skip to the trial"}
        </a>
        <header className="masthead">
          <div className="wrap masthead__inner">
            <a className="wordmark" href="#top">
              Pan<em>Loom</em>
            </a>
            <nav className="masthead__nav" aria-label={lang === "zh" ? "试用任务" : "Trial tasks"}>
              {links.map((item) => (
                <a key={item.href} href={item.href}>
                  {item.label}
                </a>
              ))}
            </nav>
            <a className="btn" href="#task-graph" onClick={startTrial}>
              {lang === "zh" ? "开始试用" : "Let’s do it"}
            </a>
            <div className="toggles">
              <button
                type="button"
                className="toggle"
                onClick={() => setLang(lang === "zh" ? "en" : "zh")}
                aria-pressed={lang === "en"}
                aria-label={lang === "zh" ? "切换为英文" : "Switch to Chinese"}
              >
                {lang === "zh" ? "中 / EN" : "EN / 中"}
              </button>
              <button
                type="button"
                className="toggle"
                onClick={() => setTheme(theme === "light" ? "dark" : "light")}
                aria-pressed={theme === "dark"}
                aria-label={lang === "zh" ? "切换明暗主题" : "Toggle colour theme"}
              >
                {theme === "light" ? (lang === "zh" ? "亮" : "Light") : lang === "zh" ? "暗" : "Dark"}
              </button>
            </div>
          </div>
          <div className="progress" aria-label={lang === "zh" ? "试用进度" : "Trial progress"}>
            {STEPS.map((step) => {
              const cls = ["progress__step", done[step.id] ? "is-done" : "", now === step.id ? "is-now" : ""]
                .filter(Boolean)
                .join(" ");
              return (
                <a
                  key={step.id}
                  className={cls}
                  href={step.href}
                  onClick={() => {
                    setStarted(true);
                    setNow(step.id);
                  }}
                >
                  {t(NAV[step.nav])}
                </a>
              );
            })}
          </div>
        </header>

        <main>
          <Hero />
          <TaskA />
          <TaskB />
          <TaskC />
          <Results />
          <Data />
        </main>

        <footer className="colophon">
          <div className="wrap colophon__grid">
            <h2>{t(COLOPHON.title)}</h2>
            <p>{t(COLOPHON.body)}</p>
            <ul>
              <li>
                <a href="https://github.com/XYX-v/panloom">GitHub</a>
              </li>
              <li>
                <a href="https://github.com/XYX-v/panloom/blob/master/CHANGELOG.md">CHANGELOG</a>
              </li>
            </ul>
          </div>
        </footer>
      </TrialContext.Provider>
    </I18nContext.Provider>
  );
}
