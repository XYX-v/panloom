import { useCallback, useEffect, useMemo, useState } from "react";
import type { Lang } from "../content/copy";
import { TASKS } from "../content/copy";
import { Hero } from "./Hero";
import { I18nContext } from "./i18n";
import { Science } from "./Science";
import { TaskA } from "./TaskA";
import { TaskB } from "./TaskB";
import { TaskC } from "./TaskC";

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
      /* private mode */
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

  const t = useCallback((text: Record<Lang, string>) => text[lang], [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, t]);

  const nav = [TASKS.graph, TASKS.impute, TASKS.audit];

  return (
    <I18nContext.Provider value={value}>
      <a className="skip-link" href="#task-graph">
        {lang === "zh" ? "跳到试用" : "Skip to the trial"}
      </a>
      <header className="masthead">
        <div className="wrap masthead__inner">
          <a className="wordmark" href="#top">
            Pan<em>Loom</em>
          </a>
          <nav className="masthead__nav" aria-label={lang === "zh" ? "试用任务" : "Trial tasks"}>
            {nav.map((item) => (
              <a key={item.id} href={`#${item.id}`}>
                {t(item.nav)}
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

      <main>
        <Hero />
        <TaskA />
        <TaskB />
        <TaskC />
        <Science />
      </main>
    </I18nContext.Provider>
  );
}
