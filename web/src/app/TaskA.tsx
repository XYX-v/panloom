import { useRef } from "react";
import { C4Graph } from "../charts/C4Graph";
import type { GraphHandle, RegionGraph } from "../charts/C4Graph";
import { TASKS } from "../content/copy";
import { useJson } from "../data/useJson";
import { count } from "../data/format";
import { useI18n } from "./i18n";

export function TaskA() {
  const { t, lang } = useI18n();
  const copy = TASKS.graph;
  const graphRef = useRef<GraphHandle>(null);
  const { data, error } = useJson<RegionGraph>("regions/c4.json");

  const result = t(copy.result)
    .replace("{nodes}", count(data?.node_count))
    .replace("{edges}", count(data?.edge_count))
    .replace("{backbone}", count(data?.backbone_count));

  return (
    <section className="task" id={copy.id}>
      <div className="wrap">
        <p className="kicker mono">{t(copy.kicker)}</p>
        <h2>{t(copy.title)}</h2>
        <p className="lead">{t(copy.lead)}</p>
        {data ? (
          <>
            <div className="export-row">
              <button type="button" className="btn btn--quiet" onClick={() => graphRef.current?.exportPng()}>
                PNG
              </button>
              <button type="button" className="btn btn--quiet" onClick={() => graphRef.current?.exportSvg()}>
                SVG
              </button>
            </div>
            <C4Graph ref={graphRef} graph={data} explore lang={lang} />
          </>
        ) : (
          <div className="plate plate--empty mono">{error ?? "loading…"}</div>
        )}
        <p className="result" role="status">
          {data ? result : t(copy.idle)}
        </p>
      </div>
    </section>
  );
}
