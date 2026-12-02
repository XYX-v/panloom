import { publicUrl } from "../model/asset";
import { citationsOf, type ReproduceItem } from "../model/reproduce";
import type { MessageKey } from "../model/messages";
import { useUi } from "./useUi";

export function ReproduceList({
  items,
  regionId,
}: {
  items: ReproduceItem[];
  regionId: string | null;
}) {
  const { state, tr } = useUi();
  if (!items.length) return <p className="quiet">{tr("reproEmpty")}</p>;
  return (
    <div className="repro">
      <p className="quiet">{tr("reproLead")}</p>
      {items.map((item) => {
        const here = regionId != null && item.region_ids.includes(regionId);
        const title = state.locale === "en" ? item.title_en : item.title_zh;
        const difference = state.locale === "en" ? item.difference_en : item.difference_zh;
        return (
          <article key={item.id} className={here ? "repro-item is-here" : "repro-item"} data-surface="reproduce" data-item={item.id}>
            <h3>{title}</h3>
            <p>{oursLine(item, tr)}</p>
            <p>{publishedLine(item, tr)}</p>
            {figureOf(item.id) ? (
              <img className="repro-figure" src={figureOf(item.id)} alt={title} />
            ) : null}
            <p className="quiet">{difference}</p>
            <p className="quiet">
              {citationsOf(item).map((cite, index) => (
                <span key={cite.doi}>
                  {index > 0 ? " · " : null}
                  <a href={cite.url} target="_blank" rel="noreferrer">
                    {cite.label}
                  </a>
                </span>
              ))}
            </p>
          </article>
        );
      })}
    </div>
  );
}

function oursLine(item: ReproduceItem, tr: (key: MessageKey, vars?: Record<string, string>) => string) {
  if (item.id === "ecoli-core") {
    return tr("reproCoreOurs", {
      genomes: String(item.ours.genomes),
      core: grouped(item.ours.core as number),
      pan: grouped(item.ours.pan as number),
    });
  }
  if (item.id === "stx2a") {
    return tr("reproStxOurs", {
      sakai: item.ours.sakai ? tr("ecoliPresent") : tr("ecoliAbsent"),
      k12: item.ours.k12 ? tr("ecoliPresent") : tr("ecoliAbsent"),
    });
  }
  const present = (item.ours.rccx_present as string[] | undefined)?.join(", ") ?? "";
  return tr("reproRccxOurs", {
    genes: present,
    nested: String(item.ours.nested_bubbles ?? 0),
  });
}

function publishedLine(item: ReproduceItem, tr: (key: MessageKey, vars?: Record<string, string>) => string) {
  if (item.id === "ecoli-core") {
    return tr("reproCorePub", {
      genomes: String(item.published.genomes),
      core: grouped(item.published.core as number),
      pan: grouped(item.published.pan as number),
    });
  }
  if (item.id === "stx2a") {
    return tr("reproStxPub");
  }
  const genes = (item.published.bimodular_order as string[] | undefined)?.join(", ") ?? "";
  return tr("reproRccxPub", { genes });
}

function grouped(value: number) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function figureOf(id: string) {
  if (id === "ecoli-core") return publicUrl("/reproduce/ecoli-core.svg");
  if (id === "stx2a") return publicUrl("/reproduce/stx2a.svg");
  if (id === "c4-rccx") return publicUrl("/reproduce/c4-rccx.svg");
  return "";
}
