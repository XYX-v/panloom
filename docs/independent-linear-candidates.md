# 人类独立线性集候选（阶段 A4）

体积和 HTTP 状态来自 `results/human/remote_probe.json`（HEAD）。样本重叠来自本机 wave 头与 HGSVC3 头，写在 `results/human/hgsvc3_overlap.json`。

wave VCF 和 L95 VCF 来自同一张 Minigraph-Cactus 图，**不能**当独立线性集。

## 候选

### 1. HGSVC3 GRCh38 插入/缺失 SV VCF（首选）

| 项 | 记录 |
|---|---|
| URL | https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/data_collections/HGSVC3/release/Variant_Calls/1.0/GRCh38/variants_GRCh38_sv_insdel_alt_HGSVC2024v1.0.vcf.gz |
| 体积 | 53014672 字节（HEAD） |
| 索引 | 同目录 `.tbi`，546178 字节，HEAD 200 |
| Range | bytes |
| 许可 | IGSR/1000 Genomes 公开 FTP。具体许可条文待读 README（README HEAD 404） |
| 与 MC 图 | 不是 Minigraph-Cactus 分解，方法上独立 |
| 与 HPRC 样本 | 直接同名 4 个：HG00733、HG02818、NA19036、NA19240。另加公开别名 NA24385=HG002。合计 5。不是高度重叠 |
| 用法 | 本机下载 53 MB VCF，脚本切五个窗口，仓库只存紧凑切片和对账 JSON |
| 限制 | 主要是 SV，不是 SNP。和 wave 位点尺度不同，等长替换记为 incomparable |

### 2. GIAB HG002 NIST SV v0.6

| 项 | 记录 |
|---|---|
| URL | https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NIST_SV_v0.6/HG002_SVs_Tier1_v0.6.vcf.gz |
| 体积 | 25738211 字节（HEAD） |
| 索引 | `.tbi` 458653 字节，HEAD 200 |
| Range | bytes |
| 许可 | GIAB 公开 |
| 与 MC 图 | NIST 线性 SV，方法上独立 |
| 与 HPRC 样本 | 本机 wave VCF 样本列表含 `HG002` |
| 限制 | 只有一个个体，不够 M1 的 300/300，只能作对照 |

### 3. IMPG 全单倍型对 GRCh38 的 PAF

| 项 | 记录 |
|---|---|
| URL | https://s3-us-west-2.amazonaws.com/human-pangenomics/pangenomes/freeze/release2/impg/pafs/hprc465vsgrch38.aln.paf.gz |
| 体积 | 6342372371 字节（HEAD） |
| 索引 | `.gzi` / `.tbi` / `.tai` 均为 HTTP 404 |
| Range | bytes，但没有索引就不能按窗口切 |
| 与 MC 图 | IMPG/PGGB 比对，方法上不是 MC |
| 限制 | 约 6.34 GB，无索引。要窗口切片必须整文件扫描或整文件下载。不作为第一选择 |

## 明确排除

| 文件 | 体积（HEAD） | 原因 |
|---|---|---|
| `hprc-v2.1-mc-grch38.wave.vcf.gz`（本机） | 已在 overnight_raw | 与图同源 |
| `hprc-v2.1-mc-grch38.L95.vcf.gz` | 3898414292 | 同一张 MC 图的分解 |
| `hprc-v2.1-mc-grch38.gbz` / `.gbz.db` | 5492627216 / 10050412544 | 走法来源，不是线性 callset。开工包禁止本机下 GBZ |

## 判定

存在方法上独立于 MC 图的候选（HGSVC3、GIAB）。因此 **A4 的停下条件未触发**。

阶段 D 已用本机 HGSVC3 切五个窗口并对账。`m1_train` 仍关：VCF 对 VCF 没有覆盖度，不能编 uncovered；match 与 uncovered 未同时达到 300。

GIAB 仍可作单样本对照。IMPG PAF 暂不下。

### 4. GIAB HG002 GRCh38 v4.2.1 高置信 BED（覆盖度可判区域）

| 项 | 记录 |
|---|---|
| URL | https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark_noinconsistent.bed |
| 体积 | 以 `results/human/remote_probe.json` 的 HEAD 为准 |
| 许可 | GIAB 公开 |
| 用法 | 定义线性方法可以评判的区间。高置信区内的仅图/等位异为覆盖度候选；区外对覆盖度不可比 |
| 限制 | 只有 HG002 一个体的高置信区域，不是走法，也不是 occupancy |

### 5. GIAB HG002 GRCh38 v4.2.1 小变异真值 VCF（单样本自召回标签）

| 项 | 记录 |
|---|---|
| URL | https://ftp-trace.ncbi.nlm.nih.gov/ReferenceSamples/giab/release/AshkenazimTrio/HG002_NA24385_son/NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark.vcf.gz |
| 体积 | 156252944 字节（HEAD，见 `results/human/hg002_truth_probe.json`） |
| 索引 | 同路径 `.tbi`，1657747 字节，HEAD 200 |
| Range | bytes |
| 许可 | GIAB 公开 |
| 与 MC 图 | NIST/GIAB 线性小变异真值，方法上独立于 Minigraph-Cactus |
| 与 HPRC 样本 | 本机 wave VCF 含样本 `HG002`（单倍型 `HG002#1`/`HG002#2`）。HG002 可能是构图用的 HPRC 成员 |
| 用法 | 超过约 50 MB，整文件不下。Docker `bcftools`/`tabix` 按 HTTP Range 切 `config/hg002_expand.yaml` 所列窗口，再与本机高置信 BED 求交 |
| 限制 | 单样本。wave 与图同源，所以标签是图对构图成员的自召回，不是群体覆盖度，也不能当独立线性集来开 `coverage_m1_train` |

五窗区内标签仍在 `results/human/hg002_truth_labels.json`：n=275（正 60 / 负 215）。扩窗试点 5 Mb（chr2:56–57、chr1:49–50、chr6:98–99、chr18:38–39、chr4:104–105）正 69 / 负 4058，每 Mb 正 13.8，60 Mb 外推正 828。扩窗后合池 n=23667（正 459 / 负 23208），leave-chromosome-out。含密度 GBDT AUROC 0.897 vs type_snp 0.554，差 0.342（0.308–0.371）；去密度 0.501，塌到只留类型；该文件 `results/models/human_m1_hg002.json` 未改。同批行无标签邻接特征来自 UCSC REST 29 个窗（整基因组未下）：1 Mb 试点 sequence 1000157 字节、simpleRepeat 55276、rmsk 440354、genomicSuperDups 289。A+D AUROC 0.623 vs type_snp 0.554，差 0.069（0.042–0.099）；只留 D 0.616 vs 只留 A 0.478，差 0.139（0.105–0.169）。`hg002_m1_train` 开，部署 A+D `gbdt`。`coverage_m1_train` 不复用。数字见 `results/human/hg002_annot_probe.json` 与 `results/models/human_m1_hg002_clean.json`。
