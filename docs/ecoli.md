# 大肠杆菌 18 株

登录号冻在 `config/ecoli.yaml`。文件从 NCBI Datasets v2 按登录号下载，只有基因组 FASTA 和 GFF，没有 reads。原始 zip 在 `overnight_raw/ecoli/`，不进 git。

## 核心 / 壳 / 云

两套数都写在 `results/ecoli/pangenome.json`：

- 基因名：RefSeq GFF 的基因 `Name`。全部株都有的是核心，只有一株有的是云，其余是壳。这不是核苷酸聚类。
- 图节点：minigraph GAF 顶点走法里该节点出现的株数。全部株都走到是核心，只有一株是云，其余是壳。没有任何走法经过的节点单独记为未走，不并进云。条数以 `results/ecoli/graph.json` 的 `node_classes` 为准。

图由这 18 株装配建成，走法是把同样的装配比回去，所以节点级核心/壳/云是构图结果，不是独立样本上的验证。

## 走法

走法来自 `minigraph -cxasm --vc`。只保留 `tp:A:P` 且 mapping quality 不低于 30 的记录，过滤写在 `gaf_filter`。`--call` 的 BED 只用来和 GAF 算 Jaccard，写在 `walk_compare`。BED 里的反向等位按 `>` / `<` 解析。K-12、Sakai、CFT073、NCTC86 的 Jaccard 是 1。IAI39 仍低于 1：GAF 有多段拆分比对，覆盖了 `--call` 对照 K-12 时没走到的 IAI39 节点。

K-12 的 GAF 走 `s2385` 而不走骨架节点 `s465`：这是图上的真实路径，不是推断错误。

## 未走节点

`results/ecoli/unassigned.json` 列出 GFA 里、但任何 GAF 走法都没经过的节点。用 `-l 1000` 重比对也找不到它们。它们是构图留下的短片段，不是生物学上的云，也不是比对长度阈值造成的。

## 质粒

Sakai 的 FASTA 还有 `NC_002127.1` 和 `NC_002128.1`，没有进这张图。每株进了哪些 contig 写在 `results/ecoli/graph_manifest.json` 的 `fasta_contigs`。图只含各株进图的染色体 contig，不含 Sakai 质粒。

## 基因到节点

GFF 区间通过同一份 GAF 落到节点，全部有名字的基因写在 `results/ecoli/gene_nodes.json`。公开文件只放示例。基因落在这个节点里，节点边界不是基因边界。GFF 有这个基因但区间没有落到任何节点的，记为未落点，不当成「无」。

点基因时画布只亮这些节点，并把窗口移到它们附近。默认窗口是参考上约 250 kb 一段。点中节点后可以再缩到它前后 20 kb。

图在 Docker 里用 `quay.io/biocontainers/minigraph:0.21--h577a1d6_3` 构建。版本号以 `results/ecoli/graph_manifest.json` 为准。K-12 是 rank-0 参考。这不是 pggb，也不是单倍型补全的训练集。GFA、GAF 和 `--call` BED 留在 `overnight_raw/ecoli/work/`，不进 git。界面上的节点图来自 `results/ecoli/graph.json`，坐标是参考 SO，不是 odgi 布局。

## 对账

线性变异来自 Docker 里的 `minimap2 -cx asm5 --cs`，查询是非参考株染色体，参考是 K-12。Sakai 质粒在解析时丢掉。图侧等位来自同一株的 `--call` BED，走参考路径的行不算变异。minimap2 拆出来的单碱基替换记为 `linear_snv`，不进对账：`--call` 是气泡尺度。插入、缺失和多碱基替换才和 `--call` 对账。条数写在 `results/ecoli/reconcile.json`。K-12 不当查询。

## 模型（任务已改）

人类窗口仍无走法。线性侧位点级是 HGSVC3 SNV/indel，覆盖度未定义，位点级 M1 与等位补全关口打开。大肠杆菌 M1 定位为诊断分析：正类是 minimap2 主比对（MAPQ≥30）没有盖住的 `--call` 事件。画布任务仍是 match 对 uncovered。着色名称是“类型诊断”，不是盲区预测。另报 covered 对照（负类 = match + writing_diff）、特征组消融、打乱标签、随机特征、去掉 IAI39、以及按 K-12 RefSeq IS/repeat 重叠分层。划分是 K-12 上 100 kb 区块留出。负类低于 300 时 `ecoli_m1_train` 关闭。另用现有 minimap2 PAF 做 1 kb 未覆盖区间，负类 69446，打开 `ecoli_coverage_train`；这不是事件级 match。点节点或气泡显示 OOF 概率、校准档区间和贡献特征，标探索。M2 主评估按基因位置五折整段留出，随机/连续遮蔽 30 次只作对照，并单独报非 core。Mash 最近株非核心 0.883，低于 MLP 0.948，未部署。误判见 `docs/m1-failures.md`。对账失败归因见 `docs/failures-attribution.md`。气泡核对见 `docs/bubble-checks.md`。论文第四、五节在 `docs/paper.md`。指标在 `results/models/ecoli_metrics.json`。补强：`make stage-e`。全量训练：`make train`。

## 额外完整装配试探

这是探查，不是已上线的 18 株结果。`config/ecoli.yaml` 和 `results/ecoli/` 没有改。原始 FASTA 在 `overnight_raw/ecoli_ext/`，不进 git。
NCBI Datasets v2 列出 RefSeq 完整基因组后核实 organism/level，新加 22 株（不含已有 18）。
对 K-12 的 minimap2 `-cx asm5 --cs` 主比对 1 kb 箱：n=102124，未覆盖（正类）8950，覆盖（负类）93174，株数 22。
40 株 minigraph 重编：skipped_timeout。minigraph -cxggs on 40 FASTAs exceeded 2400 seconds
图未重编，没有事件级 match/uncovered。上线 40 株前需要先编图。
上线命令（不要覆盖 18 株结果，另开 work 目录）：
- `docker run --rm -v E:\生物信息学\overnight_raw\ecoli_ext\work:/data quay.io/biocontainers/minigraph:0.21--h577a1d6_3 minigraph -cxggs -t 4 /data/k12.fna /data/sakai.fna /data/cft073.fna /data/nctc86.fna /data/iai39.fna /data/536.fna /data/uti89.fna /data/apeco1.fna /data/e234869.fna /data/edl933.fna /data/55989.fna /data/iai1.fna /data/ed1a.fna /data/umn026.fna /data/se15.fna /data/hs.fna /data/bl21de3.fna /data/tw14359.fna /data/14ec020_GCF_0028537151.fna /data/atcc11775_GCF_0036971652.fna /data/etech10407_GCF_0002104751.fna /data/se11_GCF_0000103851.fna /data/sms35_GCF_0000196451.fna /data/973250_GCF_0030184551.fna /data/48_GCF_0530783051.fna /data/973250_GCF_0485689451.fna /data/10253_GCF_0485715651.fna /data/003230_GCF_0485716451.fna /data/20033014_GCF_0243006851.fna /data/961414p_GCF_0485689551.fna /data/961414b_GCF_0485689651.fna /data/10153_GCF_0279258251.fna /data/12089_GCF_0405713551.fna /data/2015c4944_GCF_0030180351.fna /data/073722_GCF_0485715251.fna /data/71188a_GCF_0485713151.fna /data/eh2252_GCF_0279257451.fna /data/pv0838_GCF_0279258051.fna /data/98e11_GCF_0279257651.fna /data/gf60_GCF_0443248751.fna > ecoli40.gfa`
- `then minigraph -xasm --call /data/ecoli40.gfa /data/<strain>.fna for each assembly`
- `then reuse pipeline/ecoli_ml.py label_m1_events on the 40-strain call BEDs; do not overwrite results/ecoli/`
登录号见 `results/ecoli_ext/extra_accessions.json`。计数见 `results/ecoli_ext/probe.json`。

## Actions 40 株图

2026-12-03 `gh workflow run ecoli-ext.yml` 三次均未写出 `results/ecoli_ext/graph40_summary.json`。最后一次 https://github.com/XYX-v/panloom/actions/runs/46928788777 在 `python3 pipeline/ecoli_ext.py --graph40` 失败：`ModuleNotFoundError: No module named 'sklearn'`（`pipeline/ecoli_coverage.py` 顶层导入）。事件级 n_neg / match / uncovered 未取得。18 株 `results/ecoli/` 未改。本机已有的 1 kb 箱计数仍只在 `results/ecoli_ext/probe.json`。
