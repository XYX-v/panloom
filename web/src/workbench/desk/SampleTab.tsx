import { useEffect, useMemo, useRef, useState } from "react";
import { SOURCE, alleleChar } from "../../model/impute";
import { PAGE_SIZE, ciText, int, pct, sharePct, type DeskData, type DeskLang } from "./data";
import { download, issueText, parseHaplotype, templateSites, templateTsv, type Issue, type TemplateKind } from "./files";
import { Pager, TableScroll } from "./Pager";
import { DEMO_HAP, encodeReference, isUnreliable, resultTsv, runDemo, runUpload, type Progress, type Run } from "./sample";

type ResultFilter = "imputed" | "unreliable" | "wrong" | "all";

interface Saved {
  text: string;
  fileName: string;
  run: Run | null;
  warnings: Issue[];
  nWarnings: number;
  filter: ResultFilter;
  page: number;
}

/** Kept in memory only, so results survive closing the drawer. Never stored or sent. */
const remembered = new Map<string, Saved>();

const MAX_BYTES = 10 * 1024 * 1024;

function ResultView({
  lang,
  data,
  run,
  filter,
  page,
  onFilter,
  onPage,
  onLocate,
}: {
  lang: DeskLang;
  data: DeskData;
  run: Run;
  filter: ResultFilter;
  page: number;
  onFilter: (filter: ResultFilter) => void;
  onPage: (page: number) => void;
  onLocate: (siteIndex: number, hap?: string) => void;
}) {
  const zh = lang === "zh";
  const { pred, source, share, carriers, present, neighbors, nTyped, nSite, nWithinCutoff } = run.result;
  const demo = run.demo;
  const active = filter === "wrong" && !demo ? "imputed" : filter;

  const rows = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < run.result.nSite; i += 1) {
      const imputed = run.result.source[i] !== SOURCE.observed;
      if (active === "imputed" && !imputed) continue;
      if (active === "unreliable" && !isUnreliable(run, i)) continue;
      if (active === "wrong" && !(imputed && run.demo && run.demo.truth[i]! >= 0 && run.demo.truth[i] !== run.result.pred[i])) continue;
      out.push(i);
    }
    return out;
  }, [run, active]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const sourceLabel = (s: number) =>
    s === SOURCE.observed
      ? zh ? "你测到的" : "typed"
      : s === SOURCE.vote
        ? zh ? "补全" : "imputed"
        : s === SOURCE.majority
          ? zh ? "补全：用最常见等位填" : "imputed: most common allele"
          : zh ? "补全：10 条邻居此处都缺失" : "imputed: all 10 neighbours missing";
  const flagLabel: Record<string, string> = zh
    ? { I: "达到“可补”门槛", R: "稀有或低可靠", A: "面板里没有", "?": "不可评估" }
    : { I: "meets imputable bar", R: "rare / unreliable", A: "absent in panel", "?": "not evaluable" };

  return (
    <div>
      {demo ? (
        <div className="desk-callout">
          <p>
            <strong>
              {zh
                ? `隐藏 ${int(demo.nHidden)} 个位点，其中 ${int(demo.nScored)} 个有真实值可比，猜对 ${int(demo.nCorrect)} 个。`
                : `${int(demo.nHidden)} sites hidden, ${int(demo.nScored)} of them have a true value to compare, ${int(demo.nCorrect)} guessed right.`}
            </strong>
          </p>
          {demo.closest ? (
            <p>
              {zh
                ? `看结果时要知道：参考里和这条单倍型最像的是 ${demo.closest.name}，在 ${int(demo.closest.compared)} 个可比位点里只有 ${int(demo.closest.mismatch)} 个不同。参考里有多像的单倍型，直接影响能猜对多少，所以这个数不能套到别的样本上。`
                : `Context: the most similar reference haplotype is ${demo.closest.name}, differing at ${int(demo.closest.mismatch)} of ${int(demo.closest.compared)} comparable sites. How close the reference gets strongly affects the count, so it does not carry over to other samples.`}
            </p>
          ) : null}
          <p>
            {zh
              ? `同样这些位点，如果一律填参考里最常见的等位，能对 ${int(demo.nMajorityCorrect)} 个。做法：拿参考面板里的 ${DEMO_HAP}，把 HG002 的两条单倍型都从参考中删掉，只保留 k=100 推荐清单上的值。这是单条单倍型的演示，不是准确率估计。`
              : `Filling the most common reference allele everywhere would get ${int(demo.nMajorityCorrect)} of them. Setup: ${DEMO_HAP} from the reference panel, both HG002 haplotypes removed from the reference, only the k=100 recommended sites kept. This is a single-haplotype demo, not an accuracy estimate.`}
          </p>
        </div>
      ) : null}

      <dl className="desk-stats">
        <div>
          <dt>{zh ? "你测到并保留" : "Typed, kept as is"}</dt>
          <dd>{int(nTyped)}</dd>
        </div>
        <div>
          <dt>{zh ? "补全出来" : "Imputed"}</dt>
          <dd>{int(run.nImputed)}</dd>
        </div>
        <div>
          <dt>{zh ? "其中要小心" : "Of which unreliable"}</dt>
          <dd>{int(run.nUnreliable)}</dd>
        </div>
        <div>
          <dt>{zh ? "参考单倍型" : "Reference haplotypes"}</dt>
          <dd>{int(run.names.length)}</dd>
        </div>
      </dl>
      {run.nMajority || run.nNoNeighbor ? (
        <p className="desk-note">
          {zh
            ? `补全的位点里：${int(run.nMajority)} 个只能用最常见等位填；${int(run.nNoNeighbor)} 个最近的 10 条参考在此处全部缺失，给出的等位没有这个位点的依据。`
            : `Among imputed sites: ${int(run.nMajority)} fell back to the most common allele; at ${int(run.nNoNeighbor)} all 10 nearest references are missing, so the returned allele has no evidence at that site.`}
        </p>
      ) : null}
      {run.typedPanel === null ? (
        <p className="desk-warn">
          {zh
            ? "你填的位点组合不是 k=100 / k=200 推荐清单，也不是全部位点；这个组合没有测过准确率，上一个标签页里的数字不适用。"
            : "Your typed set is neither the k=100 / k=200 list nor all sites. No accuracy was measured for it; the figures on the other tab do not apply."}
        </p>
      ) : null}
      {!run.nImputed ? <p className="desk-note">{zh ? "所有位点都已填，没有需要补全的。" : "Every site is filled in, so nothing was imputed."}</p> : null}

      {neighbors.length ? (
        <details className="desk-help">
          <summary>{zh ? "参与投票的 10 条最相近参考单倍型" : "The 10 nearest reference haplotypes that vote"}</summary>
          <p>
            {zh
              ? "距离 = 在你测到且对方也有值的位点里，不一样的比例。权重按距离指数衰减（τ=0.002），距离最小的几条几乎决定结果，所以票数 100% 很常见，不代表一定对。"
              : "Distance = fraction of differing sites among those typed by you and observed in the reference. Weights decay exponentially with distance (tau=0.002), so the closest few decide almost everything: a 100% share is common and does not mean it is correct."}
          </p>
          {nWithinCutoff > neighbors.length ? (
            <p className="desk-warn">
              {zh
                ? `有 ${int(nWithinCutoff)} 条参考的距离不超过第 10 名；并列时按参考面板里的顺序取前 10 条。`
                : `${int(nWithinCutoff)} references are no farther than the 10th; ties are broken by panel order.`}
            </p>
          ) : null}
          <TableScroll label={zh ? "相近参考表" : "Nearest reference table"}>
            <table className="desk-table">
              <thead>
                <tr>
                  <th scope="col">{zh ? "参考单倍型" : "Reference haplotype"}</th>
                  <th scope="col">{zh ? "不同 / 可比位点" : "Differ / compared"}</th>
                  <th scope="col">{zh ? "距离" : "Distance"}</th>
                  <th scope="col">{zh ? "投票权重" : "Vote weight"}</th>
                </tr>
              </thead>
              <tbody>
                {neighbors.map((n) => (
                  <tr key={n.index}>
                    <th scope="row">{run.names[n.index]}</th>
                    <td className="desk-num">
                      {int(n.mismatch)} / {int(n.compared)}
                    </td>
                    <td className="desk-num">{n.compared ? n.distance.toFixed(4) : zh ? "无可比位点" : "no overlap"}</td>
                    <td className="desk-num">{sharePct(n.weight)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </details>
      ) : null}

      <details className="desk-help">
        <summary>{zh ? "表里每一列怎么读" : "How to read the columns"}</summary>
        <dl>
          <dt>{zh ? "票数占比" : "Vote share"}</dt>
          <dd>{zh ? "10 条最相近参考的加权投票里，投给这个等位的比例。它不是置信度，也不是“猜对的概率”。" : "Share of the weighted vote of the 10 nearest references that went to this allele. It is not a confidence or a probability of being right."}</dd>
          <dt>{zh ? "参考留一准确率" : "Reference hold-out accuracy"}</dt>
          <dd>
            {zh
              ? "在参考面板上、只遮这一个位点时：真实带这个等位的单倍型里，有多少被猜回来。是对参考面板测的，不是对你的样本测的；n 很小时数字不稳。"
              : "On the reference panel, hiding only this site: of the haplotypes that truly carry this allele, how many were recovered. Measured on the reference, not on your sample; unstable when n is small."}
          </dd>
          <dt>{zh ? "要小心" : "Unreliable"}</dt>
          <dd>
            {zh
              ? "该等位在所用参考里没达到“可补”门槛（频率 ≥5%、≥5 次、留一准确率 ≥95%、区间下限 ≥90%），或只能靠最常见等位 / 邻居全缺失得到。"
              : "The allele misses the imputable bar in the reference used (frequency ≥5%, ≥5 copies, hold-out accuracy ≥95%, CI lower bound ≥90%), or came from the most-common fallback or all-missing neighbours."}
          </dd>
        </dl>
      </details>

      <div className="desk-bar">
        <label className="desk-inline">
          <span>{zh ? "显示" : "Show"}</span>
          <select value={active} onChange={(e) => onFilter(e.target.value as ResultFilter)}>
            <option value="imputed">{zh ? "补全的位点" : "Imputed sites"}</option>
            <option value="unreliable">{zh ? "只看要小心的" : "Unreliable only"}</option>
            {demo ? <option value="wrong">{zh ? "只看猜错的" : "Wrong guesses only"}</option> : null}
            <option value="all">{zh ? "全部位点" : "All sites"}</option>
          </select>
        </label>
        <p role="status">{zh ? `${int(rows.length)} / ${int(nSite)} 行` : `${int(rows.length)} of ${int(nSite)} rows`}</p>
        <button type="button" className="desk-btn desk-btn--primary" onClick={() => download(`panloom-${data.region}-imputed-${run.kind === "demo" ? "demo-" : ""}${new Date().toISOString().slice(0, 10)}.tsv`, resultTsv(data, run))}>
          {zh ? "下载全部结果 TSV" : "Download all results (TSV)"}
        </button>
      </div>

      <TableScroll label={zh ? "结果表" : "Result table"}>
        <table className="desk-table">
          <caption className="sr-only">{zh ? "补全结果" : "Imputation results"}</caption>
          <thead>
            <tr>
              <th scope="col">{zh ? "序号" : "#"}</th>
              <th scope="col">{zh ? "位置" : "Position"}</th>
              <th scope="col">{zh ? "基因" : "Genes"}</th>
              <th scope="col">{zh ? "等位编号" : "Allele"}</th>
              <th scope="col">{zh ? "来源" : "Source"}</th>
              <th scope="col">{zh ? "票数占比（不是置信度）" : "Vote share (not confidence)"}</th>
              <th scope="col">{zh ? "邻居里带它的" : "Neighbours carrying it"}</th>
              <th scope="col">{zh ? "参考留一准确率（非本样本）" : "Reference hold-out accuracy (not this sample)"}</th>
              <th scope="col">{zh ? "参考上的分类" : "Class on reference"}</th>
              {demo ? <th scope="col">{zh ? "真实值" : "True value"}</th> : null}
              <th scope="col">
                <span className="sr-only">{zh ? "操作" : "Actions"}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((i) => {
              const s = data.summary.sites[i]!;
              const { flag, stat } = run.extra[i]!;
              const voted = !Number.isNaN(share[i]!);
              const typed = source[i] === SOURCE.observed;
              const truth = demo?.truth[i] ?? -1;
              return (
                <tr key={i} data-unreliable={isUnreliable(run, i) || undefined}>
                  <th scope="row" className="desk-num">
                    {i + 1}
                  </th>
                  <td className="desk-num">{int(s.pos)}</td>
                  <td>{s.gene_overlap.join(", ") || "—"}</td>
                  <td className="desk-num">
                    <strong>{alleleChar(pred[i]!)}</strong>
                  </td>
                  <td className="desk-num">{sourceLabel(source[i]!)}</td>
                  <td className="desk-num">{voted ? sharePct(share[i]!) : "—"}</td>
                  <td className="desk-num">{voted ? (zh ? `${carriers[i]} / ${present[i]} 条有值` : `${carriers[i]} of ${present[i]} observed`) : "—"}</td>
                  <td className="desk-num">
                    {stat ? (
                      <>
                        {pct(stat.accuracy)} <small>n={int(stat.n)}</small> <small>{ciText(stat.ci)}</small>
                      </>
                    ) : typed ? (
                      "—"
                    ) : zh ? (
                      "没有评估数据"
                    ) : (
                      "not evaluated"
                    )}
                  </td>
                  <td>{flag ? <span className={flag === "I" ? "desk-tag" : "desk-tag desk-tag--warn"}>{flagLabel[flag]}</span> : "—"}</td>
                  {demo ? (
                    <td className="desk-num">{typed ? "—" : truth < 0 ? (zh ? "缺失，不计" : "missing, not scored") : `${alleleChar(truth)} ${truth === pred[i] ? (zh ? "✓ 对" : "✓ right") : zh ? "✗ 错" : "✗ wrong"}`}</td>
                  ) : null}
                  <td>
                    <button type="button" className="desk-btn" onClick={() => onLocate(i, demo ? DEMO_HAP : undefined)} aria-label={zh ? `在矩阵里看第 ${i + 1} 号位点` : `Show site ${i + 1} in the matrix`}>
                      {zh ? "在矩阵里看" : "Show in matrix"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScroll>
      {!rows.length ? <p className="desk-empty">{zh ? "这个筛选下没有位点。" : "No site under this filter."}</p> : null}
      <Pager lang={lang} page={current} pages={pages} onPage={onPage} />
    </div>
  );
}

export function SampleTab({ lang, data, onLocate }: { lang: DeskLang; data: DeskData; onLocate: (siteIndex: number, hap?: string) => void }) {
  const zh = lang === "zh";
  const [saved, setSaved] = useState<Saved>(
    () => remembered.get(data.region) ?? { text: "", fileName: "", run: null, warnings: [], nWarnings: 0, filter: "imputed", page: 0 },
  );
  const [issues, setIssues] = useState<{ list: Issue[]; total: number }>({ list: [], total: 0 });
  const [busy, setBusy] = useState<{ stage: string; fraction: number } | null>(null);
  const [failure, setFailure] = useState("");
  const alive = useRef(true);
  const resultRef = useRef<HTMLElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    remembered.set(data.region, saved);
  }, [data.region, saved]);

  const patch = (next: Partial<Saved>) => setSaved((s) => ({ ...s, ...next }));
  const onProgress: Progress = (stage, fraction) => {
    if (alive.current) setBusy({ stage, fraction });
  };
  const stageName: Record<string, string> = zh
    ? { read: "读取文件", reference: "准备参考面板", impute: "补全中", summarise: "整理结果" }
    : { read: "Reading file", reference: "Preparing reference", impute: "Imputing", summarise: "Summarising" };

  const finish = (run: Run, warnings: Issue[], nWarnings: number) => {
    if (!alive.current) return;
    patch({ run, warnings, nWarnings, filter: "imputed", page: 0 });
    requestAnimationFrame(() => resultRef.current?.focus());
  };

  const guard = async (work: () => Promise<void>) => {
    setFailure("");
    setIssues({ list: [], total: 0 });
    patch({ run: null, warnings: [], nWarnings: 0 });
    setBusy({ stage: "reference", fraction: 0 });
    try {
      await work();
    } catch (error) {
      if (alive.current) setFailure(String(error));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const submit = () =>
    guard(async () => {
      const rows = await encodeReference(data, onProgress);
      const parsed = parseHaplotype(saved.text, {
        region: data.region,
        positions: data.sites.sites.map((s) => s.pos),
        observed: (site, allele) => rows.some((row) => row[site] === allele),
      });
      if (parsed.nErrors) {
        if (alive.current) setIssues({ list: parsed.errors, total: parsed.nErrors });
        return;
      }
      finish(await runUpload(data, parsed.query, parsed.typed, onProgress), parsed.warnings, parsed.nWarnings);
    });

  const demo = () => guard(async () => finish(await runDemo(data, onProgress), [], 0));

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setFailure("");
    setIssues({ list: [], total: 0 });
    if (file.size > MAX_BYTES) {
      setFailure(zh ? "文件超过 10 MB，不像是按模板填的单倍型表。" : "File is larger than 10 MB; it does not look like a filled template.");
      return;
    }
    const text = await file.text();
    if (alive.current) patch({ text, fileName: file.name, run: null });
  };

  const template = (kind: TemplateKind) => download(`panloom-${data.region}-template-${kind}.tsv`, templateTsv(data, kind));
  const hasDemo = data.sites.haplotypes.includes(DEMO_HAP) && templateSites(data, "k100").length > 0;

  return (
    <div>
      <p className="desk-lead">
        {zh
          ? "测了一部分位点，让参考面板补出剩下的。文件只在你的浏览器里处理，不会上传到任何地方。仅供研究和教学，不能用于临床。"
          : "Type some sites and let the reference panel fill in the rest. Your file is processed only in your browser and is never uploaded. Research and teaching only, not for clinical use."}
      </p>

      <section className="desk-card" aria-labelledby="desk-step1">
        <h3 id="desk-step1">{zh ? "第 1 步　下载模板" : "Step 1. Download a template"}</h3>
        <p>
          {zh
            ? "allele 列填“等位编号”：0 = 参考序列（REF），1、2… = 第几个替代等位（ALT），10 以上写成 A–Z。不是 A/C/G/T 碱基。编号必须按 HPRC wave VCF 的同一套位点和等位顺序得到；没测到就留空。"
            : "In the allele column enter the allele number: 0 = reference (REF), 1, 2... = which ALT, 10 and up written as A-Z. Not a base letter A/C/G/T. Numbers must follow the sites and allele order of the HPRC wave VCF; leave untyped sites empty."}
        </p>
        <div className="desk-actions">
          <button type="button" className="desk-btn desk-btn--primary" onClick={() => template("k100")}>
            {zh ? "k=100 清单模板" : "k=100 list template"}
          </button>
          <button type="button" className="desk-btn" onClick={() => template("k200")}>
            {zh ? "k=200 清单模板" : "k=200 list template"}
          </button>
          <button type="button" className="desk-btn" onClick={() => template("all")}>
            {zh ? `全部 ${int(data.sites.sites.length)} 个位点模板` : `All ${int(data.sites.sites.length)} sites template`}
          </button>
        </div>
      </section>

      <section className="desk-card" aria-labelledby="desk-step2">
        <h3 id="desk-step2">{zh ? "第 2 步　上传或粘贴填好的表" : "Step 2. Upload or paste the filled table"}</h3>
        <p>
          {zh
            ? "每次只能处理一条定相单倍型（来自同一条染色体的一套值）。二倍体样本请按相位拆成两个文件，分两次做。"
            : "One phased haplotype per run (values from the same chromosome copy). Split a diploid sample by phase into two files and run them one at a time."}
        </p>
        <div className="desk-actions">
          <button type="button" className="desk-btn" onClick={() => fileRef.current?.click()} disabled={!!busy}>
            {zh ? "选择文件…" : "Choose file…"}
          </button>
          <input
            ref={fileRef}
            type="file"
            hidden
            accept=".tsv,.txt,.csv,text/plain,text/tab-separated-values"
            onChange={(e) => {
              void readFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <span className="desk-file">{saved.fileName || (zh ? "还没选文件" : "No file chosen")}</span>
        </div>
        <label className="desk-area">
          <span>{zh ? "或直接粘贴（site_index、pos、allele 三列）" : "Or paste here (columns site_index, pos, allele)"}</span>
          <textarea rows={6} spellCheck={false} value={saved.text} onChange={(e) => patch({ text: e.target.value, fileName: "", run: null, warnings: [], nWarnings: 0 })} />
        </label>
        <div className="desk-actions">
          <button type="button" className="desk-btn desk-btn--primary" onClick={submit} disabled={!!busy || !saved.text.trim()}>
            {zh ? "检查并补全" : "Check and impute"}
          </button>
          {hasDemo ? (
            <button type="button" className="desk-btn" onClick={demo} disabled={!!busy}>
              {zh ? "用示例试一遍" : "Try the example"}
            </button>
          ) : null}
        </div>
        {busy ? (
          <div className="desk-progress" role="status">
            <span>
              {stageName[busy.stage]} {Math.round(busy.fraction * 100)}%
            </span>
            <progress max={1} value={busy.fraction} />
          </div>
        ) : null}
        {failure ? (
          <p className="desk-error" role="alert">
            {failure}
          </p>
        ) : null}
        {issues.total ? (
          <div className="desk-error" role="alert">
            <p>{zh ? `文件有 ${int(issues.total)} 处问题，改好后再试：` : `${int(issues.total)} problem(s) in the file. Fix and retry:`}</p>
            <ul>
              {issues.list.map((issue, i) => (
                <li key={i}>{issueText(issue, lang)}</li>
              ))}
            </ul>
            {issues.total > issues.list.length ? <p>{zh ? `只列出前 ${issues.list.length} 处。` : `Showing the first ${issues.list.length}.`}</p> : null}
          </div>
        ) : null}
      </section>

      <section className="desk-card" aria-labelledby="desk-step3" ref={resultRef} tabIndex={-1}>
        <h3 id="desk-step3">{zh ? "第 3 步　看结果" : "Step 3. Results"}</h3>
        {saved.nWarnings ? (
          <details className="desk-warn" open>
            <summary>{zh ? `${int(saved.nWarnings)} 条提醒` : `${int(saved.nWarnings)} warning(s)`}</summary>
            <ul>
              {saved.warnings.map((issue, i) => (
                <li key={i}>{issueText(issue, lang)}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {saved.run ? (
          <ResultView
            lang={lang}
            data={data}
            run={saved.run}
            filter={saved.filter}
            page={saved.page}
            onFilter={(filter) => patch({ filter, page: 0 })}
            onPage={(page) => patch({ page })}
            onLocate={onLocate}
          />
        ) : (
          <p className="desk-empty">{zh ? "还没有结果。完成第 2 步，或点“用示例试一遍”。" : "No result yet. Finish step 2, or try the example."}</p>
        )}
      </section>
    </div>
  );
}
