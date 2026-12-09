import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { persistPrefs, writeTrial } from "../app/prefs";
import { useSession } from "./store";
import { applySessionToSearch } from "./url";

export function UrlSync() {
  const snapshot = useSession();
  const [, setSearchParams] = useSearchParams();
  const {
    lang,
    theme,
    region,
    method,
    mask,
    panel,
    color,
    hap,
    hap2,
    node,
    bubble,
    layout,
    q,
    inspect,
    graph,
    thread,
    ref,
    skipped,
    done,
  } = snapshot;

  useEffect(() => {
    const { next, changed } = applySessionToSearch(
      { lang, theme, region, method, mask, panel, color, hap, hap2, node, bubble, layout, q, inspect, graph, thread, ref, skipped, done },
      new URLSearchParams(window.location.search),
    );
    if (changed) setSearchParams(next, { replace: true });
  }, [lang, theme, region, method, mask, panel, color, hap, hap2, node, bubble, layout, q, inspect, graph, thread, ref, skipped, done, setSearchParams]);

  useEffect(() => {
    persistPrefs({ lang: snapshot.lang, theme: snapshot.theme });
  }, [snapshot.lang, snapshot.theme]);

  useEffect(() => {
    writeTrial({ skipped: snapshot.skipped, done: snapshot.done });
  }, [snapshot.skipped, snapshot.done]);

  return null;
}
