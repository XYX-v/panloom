export const PATHS = {
  cover: "/",
  look: "/look",
  impute: "/impute",
  audit: "/audit",
  results: "/results",
  data: "/data",
} as const;

export const SITE_NAV = [
  { to: PATHS.cover, nav: "graph" as const },
  { to: PATHS.data, nav: "data" as const },
];

export const PANEL_BY_PATH: Record<string, "look" | "impute" | "audit" | "results"> = {
  [PATHS.look]: "look",
  [PATHS.impute]: "impute",
  [PATHS.audit]: "audit",
  [PATHS.results]: "results",
};

export const TASK_META: { to: string; n: 1 | 2 | 3; step: "graph" | "impute" | "audit" }[] = [
  { to: PATHS.look, n: 1, step: "graph" },
  { to: PATHS.impute, n: 2, step: "impute" },
  { to: PATHS.audit, n: 3, step: "audit" },
];

export const HASH_REDIRECTS: Record<string, string> = {
  "task-graph": PATHS.look,
  "task-impute": PATHS.impute,
  "task-audit": PATHS.audit,
  results: PATHS.results,
  data: PATHS.data,
  top: PATHS.cover,
};

export function routerBasename(): string {
  const base = import.meta.env.BASE_URL;
  if (!base || base === "/") return "/";
  return base.endsWith("/") ? base.slice(0, -1) : base;
}

export function routePath(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}
