import { useCallback, useEffect, useMemo, useState } from "react";
import { CHAPTERS, COLOPHON, HERO } from "../content/chapters";
import type { Lang } from "../content/chapters";
import { Chapter } from "./Chapter";
import { I18nContext } from "./i18n";

type Theme = "light" | "dark";

interface Prefs {
  lang: Lang;
  theme: Theme;
}

const PREF_KEY = "panloom.prefs.v2";

function readPrefs(): Prefs {
  const fallback: Prefs = { lang: "zh", theme: "light" };
  if (typeof window === "undefined") return fallback;

  let prefs: Prefs = fallback;
  try {
    const raw = window.localStorage.getItem(PREF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Prefs>;
      prefs = {
        lang: parsed.lang === "en" ? "en" : "zh",
        theme: parsed.theme === "dark" ? "dark" : "light",
      };
    }
  } catch {
    prefs = fallback;
  }

  // A query override wins so ?theme=dark / ?lang=en can be linked and screenshotted.
  const query = new URLSearchParams(window.location.search);
  const theme = query.get("theme");
  const lang = query.get("lang");
  return {
    theme: theme === "dark" || theme === "light" ? theme : prefs.theme,
    lang: lang === "en" || lang === "zh" ? lang : prefs.lang,
  };
}

export function App() {
  const initial = useMemo(readPrefs, []);
  const [lang, setLang] = useState<Lang>(initial.lang);
  const [theme, setTheme] = useState<Theme>(initial.theme);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === "en" ? "en" : "zh-CN";
    root.dataset.theme = theme;
    try {
      window.localStorage.setItem(PREF_KEY, JSON.stringify({ lang, theme }));
    } catch {
      /* storage may be unavailable in private mode */
    }
  }, [lang, theme]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      document.documentElement.dataset.motion = media.matches ? "off" : "on";
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  const t = useCallback(
    (text: Record<Lang, string>) => text[lang],
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, t]);

  return (
    <I18nContext.Provider value={value}>
      <a className="skip-link" href="#ch-02">
        {lang === "zh" ? "跳到正文" : "Skip to content"}
      </a>
      <header className="masthead">
        <div className="wrap masthead__inner">
          <a className="wordmark" href="#top">
            Pan<em>Loom</em>
          </a>
          <nav className="masthead__nav" aria-label={lang === "zh" ? "章节" : "Chapters"}>
            {CHAPTERS.filter((c) => c.nav).map((c) => (
              <a key={c.id} href={`#ch-${c.numeral}`} title={t(c.title)}>
                {c.numeral}
              </a>
            ))}
          </nav>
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
      </header>

      <main id="top">
        <div className="hero">
          <div className="wrap">
            <h1 style={{ whiteSpace: "pre-line" }}>{t(HERO.title)}</h1>
            <p className="hero__lead">{t(HERO.lead)}</p>
            <p className="hero__meta mono">{t(HERO.meta)}</p>
            <div className="hero__stage">
              <span>{lang === "zh" ? "首屏图：真实 C4 图（阶段 3 接入）" : "Hero figure: real C4 graph (wired in chapter 3 of the work)"}</span>
            </div>
          </div>
        </div>

        {CHAPTERS.map((chapter) => (
          <Chapter key={chapter.id} chapter={chapter} />
        ))}

        <footer className="colophon">
          <div className="wrap colophon__grid">
            <div>
              <h2>{t(COLOPHON.title)}</h2>
            </div>
            <div>
              <p>{t(COLOPHON.body)}</p>
            </div>
            <div>
              <ul>
                {COLOPHON.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} rel="noreferrer">
                      {t(link.label)}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </footer>
      </main>
    </I18nContext.Provider>
  );
}
