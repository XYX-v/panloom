import { useEffect, useLayoutEffect } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { COLOPHON, NAV } from "../content/copy";
import { I18nContext } from "./i18n";
import { AppLink } from "./AppLink";
import { Data } from "./Data";
import { HASH_REDIRECTS, PATHS, SITE_NAV, routePath, routerBasename } from "./paths";
import type { PanelId } from "./prefs";
import { useTrial } from "./trial";
import { UrlSync } from "../session/UrlSync";
import { useSession } from "../session/store";
import { Workbench } from "./Workbench";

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

function PanelRedirect({ panel }: { panel: PanelId }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (params.get("panel") !== panel) params.set("panel", panel);
  useLayoutEffect(() => {
    useSession.getState().setPanel(panel);
  }, [panel]);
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

function AppInner() {
  const lang = useSession((s) => s.lang);
  const theme = useSession((s) => s.theme);
  const region = useSession((s) => s.region);
  const setLang = useSession((s) => s.setLang);
  const t = useTrial().t;
  const i18n = { lang, setLang, t };

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === "en" ? "en" : "zh-CN";
    root.dataset.theme = theme;
    const name = region === "ecoli" ? "E. coli" : region.toUpperCase();
    document.title = lang === "en" ? `PanLoom · ${name} pangenome graph workbench` : `PanLoom · ${name} 泛基因组图工作台`;
  }, [lang, theme, region]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => {
      document.documentElement.dataset.motion = media.matches ? "off" : "on";
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);

  return (
    <I18nContext.Provider value={i18n}>
      <UrlSync />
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
