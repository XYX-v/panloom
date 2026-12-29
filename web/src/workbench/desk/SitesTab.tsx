import { useEffect, useMemo, useState } from "react";
import { PAGE_SIZE, ciText, int, pct, type CurvePoint, type DeskData, type DeskLang } from "./data";
import { download, siteListBed, siteListTsv } from "./files";
import { Pager, TableScroll } from "./Pager";

type PanelFilter = "any" | "k100" | "k200" | "none";

interface Filters {
  gene: string;
  hard: boolean;
  panel: PanelFilter;
  pos: string;
}

const NO_GENE = "__none__";
const EMPTY: Filters = { gene: "", hard: false, panel: "any", pos: "" };
/** Filters survive closing the drawer (for example after "show in matrix"). Memory only. */
const remembered = new Map<string, { filters: Filters; page: number }>();

export function matchPosition(query: string, pos: number, index: number): boolean {
  const q = query.replace(/[,\s]/g, "").replace(/^chr[\w]+:/i, "");
  if (!q) return true;
  const range = /^(\d+)(?:-|–|\.\.)(\d+)$/.exec(q);
  if (range) return pos >= Number(range[1]) && pos <= Number(range[2]);
  const column = /^#(\d+)$/.exec(q);
  if (column) return index + 1 === Number(column[1]);
  return /^\d+$/.test(q) && String(pos).includes(q);
}

function Accuracy({ lang, data }: { lang: DeskLang; data: DeskData }) {
  const zh = lang === "zh";
  const { curves, recommendations } = data.panel;
  const at = (list: CurvePoint[], k: number) => list.find((p) => p.k === k);
  const rows = [100, 200].flatMap((k) => [
    { k, name: zh ? "推荐清单" : "Recommended", point: at(curves.selected_rare_aware, k) },
    { k, name: zh ? "随机清单" : "Random", point: at(curves.random, k) },
  ]);
  const sel = at(curves.selected_rare_aware, 100);
  const sel200 = at(curves.selected_rare_aware, 200);
  const rand = at(curves.random, 100);
  const rec100 = recommendations["rare-aware"].k100;
  const rec200 = recommendations["rare-aware"].k200;
  const people = sel?.overall.n_individuals;
  const lower = [100, 200].flatMap((k) => {
    const a = at(curves.selected_rare_aware, k)?.overall.accuracy;
    const b = at(curves.random, k)?.overall.accuracy;
    return a != null && b != null && a < b ? [`k=${k}: ${pct(a)} vs ${pct(b)}`] : [];
  });

  return (
    <details className="desk-card" open>
      <summary>{zh ? "只测 100 / 200 个位点，能补对多少" : "How well do 100 / 200 typed sites recover the rest"}</summary>
      <TableScroll label={zh ? "准确率表" : "Accuracy table"}>
        <table className="desk-table">
          <caption className="sr-only">{zh ? "参考面板内留出评估的准确率" : "Accuracy from hold-out inside the reference panel"}</caption>
          <thead>
            <tr>
              <th scope="col">{zh ? "测几个位点" : "Typed sites"}</th>
              <th scope="col">{zh ? "位点怎么选" : "How chosen"}</th>
              <th scope="col">{zh ? "整体准确率（95% 区间）" : "Overall accuracy (95% CI)"}</th>
              <th scope="col">{zh ? "整体 n（格）" : "Overall n (cells)"}</th>
              <th scope="col">{zh ? "稀有等位准确率（95% 区间）" : "Rare-allele accuracy (95% CI)"}</th>
              <th scope="col">{zh ? "稀有 n（格）" : "Rare n (cells)"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ k, name, point }) => (
              <tr key={`${k}-${name}`}>
                <th scope="row">k={k}</th>
                <td>{name}</td>
                <td className="desk-num">
                  {pct(point?.overall.accuracy)} <small>{ciText(point?.overall.ci)}</small>
                </td>
                <td className="desk-num">{point ? int(point.overall.n) : "—"}</td>
                <td className="desk-num">
                  {pct(point?.rare.accuracy)} <small>{ciText(point?.rare.ci)}</small>
                </td>
                <td className="desk-num">{point ? int(point.rare.n) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
      <p className="desk-note">
        {zh
          ? `条件：在参考面板内部测得。每次把一个人（两条单倍型）整个拿出参考面板，只在其余人里挑位点，再补这个人没测的位点；准确率是每人猜对比例的平均（${people ?? "—"} 人），区间按人重抽样；稀有箱只算有稀有格子的人。没有外部样本验证，不代表新样本的准确率。下面清单里的“推荐清单”是用全部人一起挑出来给新样本用的，和评估时每一轮挑的清单不完全是同一张。`
          : `Conditions: measured inside the reference panel. One person (both haplotypes) is removed, sites are chosen from the others only, and that person's untyped sites are imputed; accuracy is the mean per-person fraction correct (${people ?? "—"} people), CI by resampling people; the rare bin only counts people who have rare cells. No external validation, so this is not the accuracy for a new sample. The recommended list below was chosen on everyone for new samples, so it is not exactly the list used in each evaluation round.`}
      </p>
      <p className="desk-note">
        {zh
          ? `稀有箱（真实等位在参考里频率低于 5% 的格子）的 n 两组不同，是因为两组藏起来的位点不同${rand?.n_repeats ? `（随机组还合并了 ${rand.n_repeats} 次重复）` : ""}，所以两个稀有准确率不是在同一批格子上比出来的。`
          : `The rare bin (cells whose true allele is below 5% frequency in the reference) has a different n per list because each list hides different sites${rand?.n_repeats ? ` (the random rows also pool ${rand.n_repeats} repeats)` : ""}, so the two rare accuracies are not measured on the same cells.`}
      </p>
      {lower.length ? (
        <p className="desk-warn">
          {zh
            ? `本区段里推荐清单的整体准确率低于随机清单（${lower.join("；")}）。推荐清单的选法是优先直接分型带稀有等位的位点，不是为了让补全准确率最高；而准确率只算没直接测的格子。选清单前请按你的目的权衡。`
            : `In this region the recommended list has lower overall accuracy than a random list (${lower.join("; ")}). It is built to type sites with rare alleles first, not to maximise imputation accuracy, and accuracy only counts cells that were not typed. Choose according to your goal.`}
        </p>
      ) : null}
      {sel?.must_type_median != null ? (
        <p className="desk-note">
          {zh
            ? `must_type_median = ${int(sel.must_type_median)}：“必须分型位点”指带有稀有等位（频率低于 5% 或出现不到 5 次）的位点；这是各评估轮里这类位点个数的中位数${sel200?.must_type_median !== sel.must_type_median && sel200?.must_type_median != null ? `（k=200 时 ${int(sel200.must_type_median)}）` : ""}。用全部人统计有 ${rec100 ? int(rec100.n_must_type_available) : "—"} 个，k=100 清单只收了 ${rec100 ? int(rec100.n_must_type_in_panel) : "—"} 个，k=200 收了 ${rec200 ? int(rec200.n_must_type_in_panel) : "—"} 个，其余要靠补全。`
            : `must_type_median = ${int(sel.must_type_median)}: a "must-type" site carries a rare allele (below 5% frequency or seen fewer than 5 times); this is the median count of such sites across evaluation rounds. On everyone there are ${rec100 ? int(rec100.n_must_type_available) : "—"}; the k=100 list holds ${rec100 ? int(rec100.n_must_type_in_panel) : "—"} and k=200 holds ${rec200 ? int(rec200.n_must_type_in_panel) : "—"}. The rest are imputed.`}
        </p>
      ) : null}
    </details>
  );
}

export function SitesTab({ lang, data, onLocate }: { lang: DeskLang; data: DeskData; onLocate: (siteIndex: number) => void }) {
  const zh = lang === "zh";
  const sites = data.summary.sites;
  const k100 = useMemo(() => new Set(data.panel.recommendations["rare-aware"].k100?.sites ?? []), [data]);
  const k200 = useMemo(() => new Set(data.panel.recommendations["rare-aware"].k200?.sites ?? []), [data]);
  const genes = useMemo(() => {
    const count = new Map<string, number>();
    let none = 0;
    for (const s of sites) {
      if (!s.gene_overlap.length) none += 1;
      for (const g of s.gene_overlap) count.set(g, (count.get(g) ?? 0) + 1);
    }
    return { list: [...count].sort((a, b) => a[0].localeCompare(b[0])), none };
  }, [sites]);

  const saved = remembered.get(data.region);
  const [filters, setFilters] = useState<Filters>(saved?.filters ?? EMPTY);
  const [page, setPage] = useState(saved?.page ?? 0);
  useEffect(() => {
    remembered.set(data.region, { filters, page });
  }, [data.region, filters, page]);
  const update = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  };

  const rows = useMemo(() => {
    const out: number[] = [];
    sites.forEach((s, i) => {
      if (filters.gene === NO_GENE ? s.gene_overlap.length : filters.gene && !s.gene_overlap.includes(filters.gene)) return;
      if (filters.hard && !(s.counts.R > 0 || s.counts.A > 0)) return;
      if (filters.panel === "k100" && !k100.has(i)) return;
      if (filters.panel === "k200" && !k200.has(i)) return;
      if (filters.panel === "none" && (k100.has(i) || k200.has(i))) return;
      if (!matchPosition(filters.pos, s.pos, i)) return;
      out.push(i);
    });
    return out;
  }, [sites, filters, k100, k200]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const filterText = `gene:${filters.gene === NO_GENE ? "no gene overlap" : filters.gene || "any"}; only_sites_with_R_or_A:${filters.hard ? "yes" : "no"}; panel:${filters.panel}; position:${filters.pos.trim() || "any"}`;
  const day = () => new Date().toISOString().slice(0, 10);

  return (
    <div>
      <Accuracy lang={lang} data={data} />

      <div className="desk-filters">
        <label>
          <span>{zh ? "基因" : "Gene"}</span>
          <select value={filters.gene} onChange={(e) => update({ gene: e.target.value })}>
            <option value="">{zh ? "全部" : "All"}</option>
            {genes.list.map(([g, n]) => (
              <option key={g} value={g}>
                {g} ({int(n)})
              </option>
            ))}
            {genes.none ? (
              <option value={NO_GENE}>
                {zh ? "不在任何基因内" : "No gene overlap"} ({int(genes.none)})
              </option>
            ) : null}
          </select>
        </label>
        <label>
          <span>{zh ? "推荐清单" : "Recommended list"}</span>
          <select value={filters.panel} onChange={(e) => update({ panel: e.target.value as PanelFilter })}>
            <option value="any">{zh ? "不限" : "Any"}</option>
            <option value="k100">
              {zh ? "只看 k=100 清单" : "In k=100 list"} ({int(k100.size)})
            </option>
            <option value="k200">
              {zh ? "只看 k=200 清单" : "In k=200 list"} ({int(k200.size)})
            </option>
            <option value="none">{zh ? "两张清单都不含" : "In neither list"}</option>
          </select>
        </label>
        <label>
          <span>{zh ? "位置搜索" : "Position search"}</span>
          <input type="search" value={filters.pos} placeholder={zh ? "位置、起-止 或 #序号" : "position, from-to or #index"} onChange={(e) => update({ pos: e.target.value })} />
        </label>
        <label className="desk-check">
          <input type="checkbox" checked={filters.hard} onChange={(e) => update({ hard: e.target.checked })} />
          <span>{zh ? "只看含“稀有/低可靠”或“面板里没有”等位的位点" : "Only sites with rare/unreliable or absent alleles"}</span>
        </label>
      </div>

      <div className="desk-bar">
        <p role="status">{zh ? `符合条件 ${int(rows.length)} / 全部 ${int(sites.length)} 个位点` : `${int(rows.length)} of ${int(sites.length)} sites match`}</p>
        <button type="button" className="desk-btn desk-btn--primary" disabled={!rows.length} onClick={() => download(`panloom-${data.region}-sites-${day()}.tsv`, siteListTsv(data, rows, filterText, k100, k200))}>
          {zh ? `导出这 ${int(rows.length)} 行 TSV` : `Export ${int(rows.length)} rows as TSV`}
        </button>
        <button type="button" className="desk-btn" disabled={!rows.length} onClick={() => download(`panloom-${data.region}-sites-${day()}.bed`, siteListBed(data, rows, filterText))}>
          {zh ? "导出 BED" : "Export BED"}
        </button>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) ? (
          <button type="button" className="desk-btn" onClick={() => update(EMPTY)}>
            {zh ? "清除筛选" : "Clear filters"}
          </button>
        ) : null}
      </div>

      <details className="desk-help">
        <summary>{zh ? "四种分类是什么意思" : "What the four labels mean"}</summary>
        <p>
          {zh
            ? `表里的数字是参考面板 ${int(data.summary.n_haplotypes)} 条单倍型里，属于每一类的条数。判定办法：每条单倍型轮流被评估，同一个人的两条都不当参考，只遮住这一个位点再去猜。`
            : `The numbers count reference haplotypes (of ${int(data.summary.n_haplotypes)}) in each class. Each haplotype is evaluated in turn: both haplotypes of that person are left out of the reference, only this site is hidden and then guessed.`}
        </p>
        <dl>
          <dt>{zh ? "可补" : "Imputable"}</dt>
          <dd>{zh ? "这个等位频率 ≥5%、参考里出现 ≥5 次、留一准确率 ≥95% 且 95% 区间下限 ≥90%。" : "Allele frequency ≥5%, seen ≥5 times, hold-out accuracy ≥95% with CI lower bound ≥90%."}</dd>
          <dt>{zh ? "稀有或低可靠" : "Rare or unreliable"}</dt>
          <dd>{zh ? "参考里有这个等位，但上面四条至少有一条不满足。" : "The allele is in the reference but misses at least one of the four conditions."}</dd>
          <dt>{zh ? "面板里没有" : "Absent in panel"}</dt>
          <dd>{zh ? "拿掉本人后，参考里一次也没出现过，补全猜不出来。" : "Never seen once that person is removed, so imputation cannot produce it."}</dd>
          <dt>{zh ? "不可评估" : "Not evaluable"}</dt>
          <dd>{zh ? "该单倍型这里缺失，或参考里缺失超过一半、有效观测不足 10 条。" : "Missing in that haplotype, or more than half missing in the reference, or fewer than 10 observations."}</dd>
        </dl>
      </details>

      <TableScroll label={zh ? "位点表" : "Site table"}>
        <table className="desk-table">
          <caption className="sr-only">{zh ? "位点清单" : "Site list"}</caption>
          <thead>
            <tr>
              <th scope="col" title={zh ? "和矩阵列号一致" : "Same as the matrix column number"}>
                {zh ? "序号" : "#"}
              </th>
              <th scope="col">{zh ? "位置（GRCh38）" : "Position (GRCh38)"}</th>
              <th scope="col">{zh ? "基因" : "Genes"}</th>
              <th scope="col">{zh ? "可补" : "Imputable"}</th>
              <th scope="col">{zh ? "稀有或低可靠" : "Rare / unreliable"}</th>
              <th scope="col">{zh ? "面板里没有" : "Absent"}</th>
              <th scope="col">{zh ? "不可评估" : "Not evaluable"}</th>
              <th scope="col">{zh ? "在推荐清单" : "In list"}</th>
              <th scope="col">
                <span className="sr-only">{zh ? "操作" : "Actions"}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((i) => {
              const s = sites[i]!;
              return (
                <tr key={i}>
                  <th scope="row" className="desk-num">
                    {i + 1}
                  </th>
                  <td className="desk-num">{int(s.pos)}</td>
                  <td>{s.gene_overlap.join(", ") || "—"}</td>
                  <td className="desk-num">{s.counts.I}</td>
                  <td className="desk-num">{s.counts.R}</td>
                  <td className="desk-num">{s.counts.A}</td>
                  <td className="desk-num">{s.counts["?"]}</td>
                  <td>
                    {k100.has(i) ? <span className="desk-tag">k=100</span> : null}
                    {k200.has(i) ? <span className="desk-tag">k=200</span> : null}
                    {!k100.has(i) && !k200.has(i) ? "—" : null}
                  </td>
                  <td>
                    <button type="button" className="desk-btn" onClick={() => onLocate(i)} aria-label={zh ? `在矩阵里看第 ${i + 1} 号位点` : `Show site ${i + 1} in the matrix`}>
                      {zh ? "在矩阵里看" : "Show in matrix"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>
      {!rows.length ? <p className="desk-empty">{zh ? "没有符合条件的位点。换个筛选条件试试。" : "No site matches. Try other filters."}</p> : null}
      <Pager lang={lang} page={current} pages={pages} onPage={setPage} />
    </div>
  );
}
