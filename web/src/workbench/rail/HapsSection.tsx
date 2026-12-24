import { useMemo, useState } from "react";
import type { RegionId } from "../../app/prefs";
import type { Lang } from "../../content/copy";
import { BENCH } from "../../content/copy";
import { HAP_COLORS } from "../../model/demo";
import { GHOST_COLORS } from "../constants";
import type { HapSort } from "../../model/hapStats";
import { Chip } from "../ui/Chip";
import { Icon } from "../ui/Icon";

type TFn = (text: Record<Lang, string>) => string;

const PAGE = 200;

function colorOf(id: string, slotA: string | null, slotB: string | null): string {
  if (id === slotA) return HAP_COLORS[0];
  if (id === slotB) return HAP_COLORS[1];
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return GHOST_COLORS[h % GHOST_COLORS.length] ?? "#5c6573";
}

export function HapsSection({
  lang,
  t,
  usingGbz,
  region,
  threads,
  threadFilter,
  setThreadFilter,
  thread,
  thread2,
  hap,
  hap2,
  hapRows,
  hapFilter,
  setHapFilter,
  hapSort,
  setHapSort,
  cluster,
  setCluster,
  pickThread,
  pickHaplotype,
  setThread,
  setThread2,
  setHap,
  setHap2,
}: {
  lang: Lang;
  t: TFn;
  usingGbz: boolean;
  region: RegionId;
  threads: string[];
  threadFilter: string;
  setThreadFilter: (value: string) => void;
  thread: string | null;
  thread2: string | null;
  hap: string | null;
  hap2: string | null;
  hapRows: { id: string; missing: number }[];
  hapFilter: string;
  setHapFilter: (value: string) => void;
  hapSort: HapSort;
  setHapSort: (sort: HapSort) => void;
  cluster: boolean;
  setCluster: (value: boolean) => void;
  pickThread: (id: string) => void;
  pickHaplotype: (id: string) => void;
  setThread: (id: string | null) => void;
  setThread2: (id: string | null) => void;
  setHap: (id: string | null) => void;
  setHap2: (id: string | null) => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  const slotA = usingGbz ? thread : hap;
  const slotB = usingGbz ? thread2 : hap2;
  const filter = usingGbz ? threadFilter : hapFilter;
  const setFilter = usingGbz ? setThreadFilter : setHapFilter;
  const pickRow = usingGbz ? pickThread : pickHaplotype;

  const rows = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (usingGbz) {
      const list = (needle ? threads.filter((name) => name.toLowerCase().includes(needle)) : threads)
        .slice()
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
      return list.map((id) => ({ id, missing: 0 }));
    }
    const list = needle ? hapRows.filter((row) => row.id.toLowerCase().includes(needle)) : hapRows;
    if (hapSort === "missing") return [...list].sort((a, b) => b.missing - a.missing || a.id.localeCompare(b.id, undefined, { numeric: true }));
    return [...list].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: "base" }));
  }, [usingGbz, threads, hapRows, filter, hapSort]);

  const shown = rows.slice(0, limit);

  function setA(id: string) {
    if (usingGbz) {
      if (thread2 === id) setThread2(null);
      setThread(id);
      return;
    }
    if (hap2 === id) setHap2(null);
    setHap(id);
  }

  function setB(id: string) {
    if (usingGbz) {
      if (thread === id) return;
      setThread2(id);
      return;
    }
    if (hap === id) return;
    setHap2(id);
  }

  function clearSlots() {
    if (usingGbz) {
      setThread(null);
      setThread2(null);
      return;
    }
    setHap(null);
    setHap2(null);
  }

  function swapSlots() {
    if (usingGbz) {
      const a = thread;
      const b = thread2;
      setThread(b);
      setThread2(a);
      return;
    }
    const a = hap;
    const b = hap2;
    setHap(b);
    setHap2(a);
  }

  const shownLabel = t(BENCH.shownOf).replace("{n}", String(shown.length)).replace("{total}", String(rows.length));

  return (
    <div className="wb-side__stack" data-block="filter">
      <p className="wb-side__hint">
        {usingGbz
          ? lang === "zh"
            ? "这里是 GBWT thread，不是样本单倍型。SAMPLE 未映射，不能把 thread 当成 HG002。"
            : "These are GBWT threads, not sample haplotypes. SAMPLE is not mapped."
          : lang === "zh"
            ? "样本单倍型。对照用观测等位。"
            : "Sample haplotypes. Compare uses observed alleles."}
      </p>
      <div className="wb-ab">
        <Chip variant="pair-a" color={HAP_COLORS[0]} onRemove={slotA ? () => (usingGbz ? setThread(null) : setHap(null)) : undefined}>
          {slotA ?? "A"}
        </Chip>
        <button type="button" className="wb-icon-btn" aria-label={lang === "zh" ? "互换 A/B" : "Swap A/B"} disabled={!slotA && !slotB} onClick={swapSlots}>
          <Icon name="swap" size={14} />
        </button>
        <Chip variant="pair-b" color={HAP_COLORS[1]} onRemove={slotB ? () => (usingGbz ? setThread2(null) : setHap2(null)) : undefined}>
          {slotB ?? "B"}
        </Chip>
        <button type="button" className="wb-side__btn wb-side__btn--tiny" onClick={clearSlots} disabled={!slotA && !slotB}>
          {lang === "zh" ? "清空" : "Clear"}
        </button>
      </div>
      {slotA && slotB ? (
        <p className="wb-side__meta mono">
          A {slotA} vs B {slotB}
        </p>
      ) : (
        <p className="wb-side__hint">{lang === "zh" ? "点 A / B 填对照槽" : "Use A / B to fill compare slots"}</p>
      )}

      <input
        className="wb-side__input"
        data-surface="thread-filter"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        placeholder={usingGbz ? "thread_0" : region === "ecoli" ? "lacZ" : "HG002"}
        aria-label={usingGbz ? t(BENCH.threads) : t(BENCH.haps)}
      />

      <div className="wb-side__row">
        <button type="button" className={hapSort === "id" ? "wb-seg is-on" : "wb-seg"} aria-pressed={hapSort === "id"} onClick={() => setHapSort("id")}>
          id
        </button>
        <button
          type="button"
          className={hapSort === "missing" ? "wb-seg is-on" : "wb-seg"}
          aria-pressed={hapSort === "missing"}
          disabled={usingGbz}
          title={usingGbz ? (lang === "zh" ? "thread 无缺失计数" : "threads have no missing counts") : undefined}
          onClick={() => setHapSort("missing")}
        >
          {lang === "zh" ? "缺失" : "missing"}
        </button>
        <button
          type="button"
          className={cluster ? "wb-seg is-on" : "wb-seg"}
          aria-pressed={cluster}
          disabled={usingGbz}
          title={usingGbz ? (lang === "zh" ? "GBZ thread 不能按缺失聚类" : "GBZ threads cannot cluster by missingness") : t(BENCH.cluster)}
          onClick={() => setCluster(!cluster)}
        >
          {t(BENCH.cluster)}
        </button>
      </div>

      <p className="wb-side__meta">{shownLabel}</p>

      {usingGbz && !threads.length ? (
        <p className="wb-side__hint">{lang === "zh" ? "这个窗口没有 thread。" : "No threads in this window."}</p>
      ) : null}

      <div className="wb-hap-list" data-surface="thread-picker" data-block="threads">
        {shown.map((row) => {
          const on = row.id === slotA || row.id === slotB;
          return (
            <div key={row.id} className={on ? "wb-hap-row is-on" : "wb-hap-row"}>
              <button
                type="button"
                className="wb-hap-row__main"
                data-surface="thread-row"
                data-thread={row.id}
                onClick={() => pickRow(row.id)}
              >
                <span className="wb-dot" style={{ background: colorOf(row.id, slotA, slotB) }} aria-hidden="true" />
                <span className="mono">{row.id}</span>
                {!usingGbz ? <span className="wb-hap-row__miss mono">{row.missing}</span> : null}
              </button>
              <button type="button" className={row.id === slotA ? "wb-slot is-on" : "wb-slot"} aria-pressed={row.id === slotA} onClick={() => setA(row.id)}>
                A
              </button>
              <button type="button" className={row.id === slotB ? "wb-slot is-b is-on" : "wb-slot is-b"} aria-pressed={row.id === slotB} onClick={() => setB(row.id)}>
                B
              </button>
            </div>
          );
        })}
      </div>
      {rows.length > limit ? (
        <button type="button" className="wb-side__btn" onClick={() => setLimit((n) => n + PAGE)}>
          {lang === "zh" ? "显示更多" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}
