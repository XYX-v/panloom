import { useCallback, useEffect, useMemo, useState } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { COLOPHON, NAV } from "../content/copy";
import type { Lang } from "../content/copy";
import { I18nContext } from "./i18n";
import { AppLink } from "./AppLink";
import { Data } from "./Data";
import { HASH_REDIRECTS, PANEL_BY_PATH, PATHS, SITE_NAV, routePath, routerBasename } from "./paths";
import { isPanel, persistPrefs, readQuery, readTrial, writeTrial } from "./prefs";
import type { MaskPct, MethodKey, PanelId, RegionId, Theme, TrialPersist, TrialStep } from "./prefs";
import { TrialContext, useTrial } from "./trial";
import { Workbench } from "./Workbench";

const QUERY_KEYS = ["region", "method", "mask", "lang", "theme", "panel"] as const;

function HashRedirect() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const raw = window.location.hash.replace(/^#/, "").split("?")[0];
    const next = raw ? HASH_REDIRECTS[raw] : undefined;
    if (!next) return;
    navigate({ pathname: next, search: location.search, hash: "" }, { replace: true });
  }, [navigate, location.search, location.hash]);

  return null;
}

function QuerySync() {
  const { region, method, mask, lang, theme, panel } = useTrial();
  const [, setSearchParams] = useSearchParams();

  useEffect(() => {
    const next = new URLSearchParams(window.location.search);
    const values: Record<(typeof QUERY_KEYS)[number], string> = { region, method, mask, lang, theme, panel };
    let changed = false;
    for (const key of QUERY_KEYS) {
      if (next.get(key) !== values[key]) {
        next.set(key, values[key]);
        changed = true;
      }
    }
    if (changed) setSearchParams(next, { replace: true });
    persistPrefs({ lang, theme });
  }, [region, method, mask, lang, theme, panel, setSearchParams]);

  return null;
}

function PanelRedirect({ panel }: { panel: PanelId }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (params.get("panel") !== panel) params.set("panel", panel);
  return <Navigate to={{ pathname: PATHS.cover, search: `?${params.toString()}` }} replace />;
}

function DataShell() {
  const { lang, theme, setLang, setTheme, t } = useTrial();
  const location = useLocation();
  const path = routePath(location.pathname);

  return (
    <>
      <a className="skip-link" href="#main">
        {lang === "zh" ? "跳到内容" : "Skip to content"}
      </a>
      <header className="masthead">
        <div className="wrap masthead__inner">
          <AppLink className="wordmark" to={PATHS.cover}>
            Pan<em>Loom</em>
          </AppLink>
          <nav className="masthead__nav" aria-label={lang === "zh" ? "站点" : "Site"}>
            {SITE_NAV.map((item) => (
              <AppLink key={item.to} to={item.to} aria-current={path === item.to ? "page" : undefined}>
                {t(NAV[item.nav])}
              </AppLink>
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
      <main id="main" className="page">
        <Outlet />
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
    </>
  );
}

function panelFromPath(): PanelId {
  if (typeof window === "undefined") return "look";
  const path = routePath(window.location.pathname);
  return PANEL_BY_PATH[path] ?? (isPanel(new URLSearchParams(window.location.search).get("panel")) ? (new URLSearchParams(window.location.search).get("panel") as PanelId) : "look");
}

function AppInner() {
  const initial = useMemo(readQuery, []);
  const storedTrial = useMemo(readTrial, []);
  const [lang, setLang] = useState<Lang>(initial.lang);
  const [theme, setTheme] = useState<Theme>(initial.theme);
  const [region, setRegion] = useState<RegionId>(initial.region);
  const [method, setMethod] = useState<MethodKey>(initial.method);
  const [mask, setMask] = useState<MaskPct>(initial.mask);
  const [panel, setPanel] = useState<PanelId>(panelFromPath());
  const [skipped, setSkipped] = useState(storedTrial.skipped);
  const [done, setDone] = useState<Record<TrialStep, boolean>>(storedTrial.done);

  const finished = skipped || (done.graph && done.impute && done.audit);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === "en" ? "en" : "zh-CN";
    root.dataset.theme = theme;
  }, [lang, theme]);

  useEffect(() => {
    const snapshot: TrialPersist = { skipped, done };
    writeTrial(snapshot);
  }, [skipped, done]);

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
    setSkipped(false);
  }, []);

  const skipTrial = useCallback(() => {
    setSkipped(true);
  }, []);

  const markDone = useCallback((step: TrialStep) => {
    setDone((prev) => ({ ...prev, [step]: true }));
  }, []);

  const trial = useMemo(
    () => ({
      lang,
      theme,
      region,
      method,
      mask,
      panel,
      setLang,
      setTheme,
      setRegion,
      setMethod,
      setMask,
      setPanel,
      done,
      skipped,
      finished,
      startTrial,
      skipTrial,
      markDone,
      t,
    }),
    [lang, theme, region, method, mask, panel, done, skipped, finished, startTrial, skipTrial, markDone, t],
  );

  return (
    <I18nContext.Provider value={i18n}>
      <TrialContext.Provider value={trial}>
        <QuerySync />
        <HashRedirect />
        <Routes>
          <Route path={PATHS.cover} element={<Workbench />} />
          <Route path={PATHS.look} element={<PanelRedirect panel="look" />} />
          <Route path={PATHS.impute} element={<PanelRedirect panel="impute" />} />
          <Route path={PATHS.audit} element={<PanelRedirect panel="audit" />} />
          <Route path={PATHS.results} element={<PanelRedirect panel="results" />} />
          <Route element={<DataShell />}>
            <Route path={PATHS.data} element={<Data />} />
          </Route>
          <Route path="*" element={<Navigate to={PATHS.cover} replace />} />
        </Routes>
      </TrialContext.Provider>
    </I18nContext.Provider>
  );
}

export function App() {
  return (
    <BrowserRouter basename={routerBasename()}>
      <AppInner />
    </BrowserRouter>
  );
}
