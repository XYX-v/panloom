/** Prefix a site-root path with Vite's base (local `/`, Pages `/panloom/`). */
export function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL ?? "/";
  const rel = path.replace(/^\/+/, "");
  return base.endsWith("/") ? `${base}${rel}` : `${base}/${rel}`;
}
