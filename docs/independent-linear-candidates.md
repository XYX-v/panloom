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
