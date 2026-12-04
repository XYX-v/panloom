# PanLoom 总步骤 v2（2026-11-20 起生效）

本文取代 `docs/acceptance.md` 第 4 节的阶段顺序。`acceptance.md` 的判定表、对照表、执行记录继续有效。

做完每一步，对照本文该步的“验收”一行自检。不符合就停下来和用户讨论，不绕过去。

## 0. 已定的决定

| 项 | 决定 |
|---|---|
| 人类 M1/M2 | 要做人类，不接受大肠杆菌替代。大肠杆菌保留为独立对账与诊断主线。 |
| 本机 wave VCF | 允许读，用作人类单倍型矩阵来源。仍禁止当独立线性集。 |
| 远程体积检查 | 允许 HEAD 查 `.gbz.db`、PAF 等，不下载内容。 |
| 大文件下载 | GBZ 与其它大文件可以在 GitHub Actions runner 上下载，本机不存。小于约 50 MB 且 HEAD 已核实的文件允许下到 `overnight_raw/`，仓库只存切片。 |
| 公开仓库 | GitHub 账号 [XYX-v](https://github.com/XYX-v)。仓库 [panloom](https://github.com/XYX-v/panloom) 已建立。GitHub Pages：https://xyx-v.github.io/panloom/ 。 |
| 同学试用 | 先不给名单和时间。项目做好后再做试用。 |
| 论文 | 最后做。福大模板、学号、姓名、课程名称先不给。 |

## 1. 红线（任何步骤都不能破）

1. 不读、不改、不复制 `E:\生物信息学\landfall`。
2. 不发明走法、等位、URL、体积、单倍型条数、AUROC。拿不到就写“未取得”。
3. wave VCF 与图同源，不当独立线性集。
4. 界面数字只来自 `results/` 或标明配置。
5. 人类 `m1_train` / `m2_train` 只有在数据真实、划分测试通过、门槛数字满足后才改，改动必须由脚本写入 `ml_feasibility.json`，不手改。
6. 不下载未核实的内容。新文件先在本文写明地址、体积、来源，HEAD 通过后再下。GBZ 与其它大文件（HPRC GBZ、40 株大肠杆菌装配与 minigraph 构图）可以在 GitHub Actions runner 上下载，本机不存、不跑这些下载。本机允许下已核实且小于约 50 MB 的 BED/VCF 切片源。步骤写在 `docs/usage.md`。
7. 不恢复工作台。不做 PWA。无临床结论。
8. 不编同学试用的人数和时间。
9. 未经用户要求不提交；本文第 2 节明确写了提交的步骤除外。
10. 不部署更差的 GRU/GBDT。覆盖度关口必须有标签来源，不手改 `ml_feasibility.json`。

白名单（2026-12-01 放宽，HEAD 后才下）：

| 文件 | URL | 角色 |
|---|---|---|
| GIAB HG002 GRCh38 高置信 BED | `.../NISTv4.2.1/GRCh38/HG002_GRCh38_1_22_v4.2.1_benchmark_noinconsistent.bed` | 覆盖度可判区域 |
| GIAB v4.2.1 README | `.../NISTv4.2.1/README_v4.2.1.txt` | 来源说明 |
| NCBI 大肠杆菌完整装配 | Datasets v2，登录号先写入 `config/ecoli.yaml` | 负类过 300、M2 统计力 |

GBZ 本机禁下这一条不放宽。

## 2. 阶段与步骤

### 阶段 A：不下载的核实（先做）

**A1. 读本机 wave VCF 的头与样本数。**
- 用 Docker 里的 bcftools，只看 header 和样本列表，不展开全文件。
- 记录：样本数、单倍型数、FORMAT 字段、contig 命名（`GRCh38#0#chr6` 还是 `chr6`）。
- 验收：数字写入 `results/human/wave_vcf_header.json`，来自命令输出，不手写。

**A2. 查五个窗口在 wave VCF 里的位点数。**
- 用 tabix 取窗口，只统计位点数、多等位位点数、缺失基因型比例。
- 验收：五行统计入 `results/human/wave_window_counts.json`。位点数为 0 的窗口如实标出。

**A3. HEAD 查远程文件，只记录体积与是否有 Range、索引。**
- 查 `hprc-v2.1-mc-grch38.gbz.db`、`hprc465vsgrch38.aln.paf.gz`（含是否有 `.tbi`/`.gzi`/`.tai`）、L95 VCF。
- 验收：写入 `results/human/remote_probe.json`。HEAD 失败的写“未取得”。

**A4. 查独立线性集候选。**
- 候选方向：impg PAF 对 GRCh38 的比对（与 MC 构图方法不同）；公开 SV 集（HGSVC、GIAB 的 SV VCF 等）。
- 每个候选写：URL、体积、许可、与 HPRC 装配是否重叠（样本是否相同）。URL 和体积没核实的写“待核实”，不能写成事实。
- 验收：`docs/independent-linear-candidates.md`。不下载。
- **停下来讨论条件：** 没有任何候选能做到“独立于 MC 图”。

### 阶段 B：人类单倍型矩阵（本机 wave VCF）

**B1. 矩阵构建脚本。**
- 窗口内每个位点 × 每条单倍型的等位，缺失保持 `unknown`。
- 映射到 SV 气泡：按参考坐标区间重叠；一个气泡对应多个 VCF 位点时，保留 VCF 位点作为列，同时给出 `bubble_id` 列表；对不上的位点标 `unmapped`。
- 输出：`results/<id>/alleles.json` 或同名 parquet；记录来源是 wave VCF。
- 验收：行列数和 `bcftools query` 的计数一致；单元测试覆盖缺失、多等位、反向等位。

**B2. 页面接入。**
- 矩阵行数不再是 0；每格标明“观测”；缺失与观测可区分。
- 页脚说明：矩阵来自 wave VCF，与图同源。
- 验收：矩阵行数来自 `results/`；中英文词典同步；`banned` 串测试通过。

**B3. 更新可行性记录。**
- 人类 `m2` 前置条件：单倍型 ≥ 40、个体 ≥ 20、窗口内位点数。由脚本算。
- 人类 `m1` 前置条件保持关：没有独立线性集。
- 验收：`ml_feasibility.json` 的 gate 由脚本写，测试比对。

### 阶段 C：人类 M2

**C1. 划分。**
- 按个体留出（同一个体的两条单倍型不拆开）。再加一层按窗口位置整段留出。
- 验收：单测断言训练/测试的个体集合不相交。

**C2. 基线。**
- 众数、最近邻、Li–Stephens。统一指标：位点级准确率、按等位频率分箱准确率。
- 验收：同一份划分、同一份遮蔽，结果表齐全。

**C3. 序列模型。**
- GRU 或小 Transformer，同划分同指标。torch CPU 已装，先在小窗口试通再全量。
- 验收：与基线同表；固定种子重训，指标差在容差内（容差写入配置）。

**C4. 遮蔽实验。**
- 随机遮蔽 5%、20%、50%，加连续遮蔽。重复次数与置信区间写明，重复次数不夸大。
- 验收：重复次数和 CI 来自脚本输出。

**C5. 泄漏检查。**
- 近亲个体、同一家系、相邻位点连锁是否造成虚高；至少做一个“去掉最近邻个体”的对照。
- 验收：写入 `docs/model-card-m2.md`，不通过的要写明。

**C6. 模型卡与页面。**
- 页面矩阵里预测格子与观测格子视觉区分；模型栏显示指标与限制。
- 验收：页面数字等于 `results/models/` 文件；测试比对。

**停下来讨论条件：** 人类 M2 不优于众数。此时如实写结果，不换指标凑数。

### 阶段 D：人类 M1 与对账

**D1. 若 A4 找到合规独立集。**
- 在 GitHub Actions 里下载，切五窗口，写入 `results/<id>/linear.*`，仓库只存切片。
- 对账五类写入 `results/<id>/reconcile.json`，位点级 `records` 可钻取。
- 验收：五类计数之和等于总数；人类 `status` 变为 `compared` 由脚本写。

**D2. M1 标签与门槛。**
- 正负类各 ≥ 300 才开 `m1_train`。不够就保持关，写明数字。
- 验收：门槛数字来自脚本；不够时页面显示“关闭”。

**D3. 若 A4 没有合规独立集。**
- 人类 M1 保持关闭，文档写明原因。大肠杆菌 M1 保留为诊断，不称“盲区预测”。
- 验收：`acceptance.md` 判定表更新为“结构性未达标”。

### 阶段 E：大肠杆菌补强

**E1.** 页面“盲区风险”改成与诊断一致的名称，模型栏显示类型单独 AUROC。
**E2.** M1 按重复分层（先把重复注释接到事件）。
**E3.** 点气泡显示概率、区间、贡献特征，标“探索”。
**E4.** 划分单测、泄漏测试、固定种子容差测试、预计算与模型输出一致测试。
**E5.** 对账 `records` 写入位点级，五类可钻取。
**E6.** 对账失败 ≥ 30 条逐条归因，M1 的 30 条误判各写一行，条数由脚本统计。
**E7.** 气泡分类人工核对 ≥ 40 条，结果入库，核对人写“用户/协作者”，不编。

验收：每项对应一个测试或一个 `results/` 文件。

### 阶段 F：评估与性能

**F1.** 坐标往返 10 万点测试，数量写入结果。
**F2.** 首屏与缩放性能实测，机器配置写入结果。
**F3.** Lighthouse 与 axe，严重项必须修。
**F4.** Playwright：联动规则表每一行一个测试。

### 阶段 G：产品化与 CI

**G1.** `.github/workflows`：Python 单测 + `npm test` + tsc。Issue/PR 模板。
**G2.** `demo-data/`：不用下载大文件也能离线体验。
**G3.** 实测 `pip install` 与 CLI 子命令。
**G4.** Docker 镜像拉取问题：换国内可用镜像源或固定 digest；实测 `docker compose up`，不能实测就写“未实测”。
**G5.** 会话导出：HTML、表、GFA、BED、`reproduce.sh`，在干净目录实测。
**G6.** `make data`：缺文件时提示来源，记录 sha256；大文件步骤放 Actions，说明写进 `docs/usage.md`。
**G7.** 补 `docs/architecture.md`、`data-dictionary.md`、`evaluation.md`、`paper-notes.md`。
**G8.** `DATA_MANIFEST.json` 的 sha256 填全。

### 阶段 H：发布

**H1.** 建 GitHub 公开仓库并推送（需账号信息）。
**H2.** GitHub Pages 静态站，未登录浏览器完成一个完整案例。
**H3.** README 顶部放链接；curl 示例实测。
**H4.** 打 `v1.0.0`，发布说明只引用 `results/`。

### 阶段 I：试用与录屏

**I1.** 先改任务单与界面，找到人以后再做第一轮（≥ 3 人，不讲解，记时间与卡点）。
**I2.** 按卡点改界面，再做第二轮 ≥ 3 人。数据写入 `docs/usability.md`，不编。
**I3.** 3 分钟录屏：缩放、选气泡、矩阵联动、对照、对账、导出。

### 阶段 J：论文与发送（最后）

**J1.** 福大格式全文、案例图、汉字数、图表脚本、AI 使用说明（模板待给）。
**J2.** 邮件主题 `学号_姓名_课程名称`，附论文，正文放仓库链接。
**J3.** 2026-12-15 23:59 前发出，QQ 确认截图留存。

## 3. 执行顺序

A → B → C → D → E → F → G → H → I → J

可并行：G 与 E 不依赖人类数据，A 的核实结果出来前先做 G 也可以。但本文规定 **A 先做**，因为 B–D 的方案取决于它。

## 4. 需要用户提供的信息

1. GitHub 账号与仓库名（阶段 H）。
2. 福大论文模板或格式说明（阶段 J）。
3. 学号、姓名、课程名称（阶段 J）。
4. 试用同学名单和时间（阶段 I）。

## 5. 停下来讨论的条件汇总

- A1/A2：wave VCF 的头或窗口位点和预期不符，例如没有基因型、窗口为空。
- A4：没有任何独立于 MC 图的线性候选。
- B1：位点与气泡映射比例很低，导致矩阵无法在图上标出。
- C3：序列模型不优于众数。
- D1：独立集样本与 HPRC 装配高度重叠，不能算独立。
- 任一测试失败且原因不是一眼能修。
- 需要下载文件但地址、体积、来源没核实。
- Docker、网络、账号必须用户操作。

## 6. 执行记录

| 日期 | 步骤 | 自检 | 结果 |
|---|---|---|---|
| 2026-11-20 | 写入本文 | 含决定、红线、阶段 A–J、停下条件 | 通过 |
| 2026-11-20 | A1–A2 | Docker bcftools 1.21；wave VCF 样本 232，contig 为 `chr6` 不是 `GRCh38#0#chr6`；五窗位点均 > 0 | 通过 |
| 2026-11-20 | A3 | HEAD 写入 `results/human/remote_probe.json`；PAF 无索引为 404 | 通过 |
| 2026-11-20 | A4 | HGSVC3 与 GIAB 方法独立于 MC；wave/L95 排除。停下条件未触发 | 通过 |
| 2026-11-20 | B1–B3 | wave VCF 矩阵写入 `results/<id>/alleles.json`；页面气泡格区分观测/未知；`m1_train`/`m2_train` 仍关；`m2_preconditions` 为真 | 通过 |
| 2026-11-20 | C1–C6 | 按个体留出+位点块；NN 0.988 / LS 0.979 / 众数 0.904，NN 配对差 0.084 区间不含 0；GRU 0.894 低于众数，未部署；固定种子重训差 0.005≤0.02；去近邻后 NN 只降 0.004；页面斜线为预测。`m2_train` 开，`m1_train` 仍关 | 通过（GRU 未优于众数，已如实记录，未换指标） |
| 2026-11-20 | D1–D2 | 本机 HGSVC3 53 MB；直接重叠 4 + NA24385=HG002 共 5，非高度重叠；五窗 linear 142 条 SV；pooled match 0 / graph_only 4919 / linear_only 42 / allele_mismatch 100 / incomparable 21883，之和 26944；`m1_train` 关（uncovered 未定义，match=0） | 通过 |
| 2026-11-20 | C 补强 | C4 上 rho_grid 选出 0.002（五值只差 ~0.0001）；GRU 12 epoch；遮蔽五窗。合池位点块：NN 0.988 / LS 0.967 / 众数 0.904 / GRU 0.895。NN 配对差 0.084 区间不含 0；GRU 低于众数未部署、未换指标。重训差 0.010≤0.02。`m2_train` 开，`m1_train` 仍关 | 通过（合池 LS 低于补强前 0.979，因 rho 只在 C4 上选；已如实记录） |
| 2026-11-20 | C 分层与泄漏 | 稀有位点 NN 0.541 / LS 0.512 / 众数 0（n=52023）。nn_ls 合池 0.987，未超过 NN 0.988，未部署。去掉最近 1/3/5 个个体后 NN 分别降 0.004 / 0.009 / 0.015，仍高于众数。`m2_train` 开 | 通过（组合方法未优于 NN，已如实记录，未换指标） |
| 2026-11-20 | P0 图页与导出 | 气泡表+CSV；wave 两行对照；矩阵聚类；画布着色；五类计数与 match=0 说明；`panloom export` 写 HTML/BED/GFA/`reproduce.sh` | 进行中（Playwright/单测随后） |
| 2026-11-20 | 额外大肠杆菌 | 解冻 `config/ecoli.yaml`，追加 13 株公开装配。organism/level 来自 NCBI Datasets `dataset_report`，写入 `results/ecoli/extra_accessions.json`。拒绝非大肠杆菌与空登录号。图未重编，负类仍是 73 | 登录号已核实，下载进行中 |
| 2026-11-20 | GBZ 走法 | `pipeline/gbz_walks.py` + Actions；本机无 GBZ 时写 not_obtained，不编路径 | 脚本已写，尚未抽出走法 |
| 2026-11-21 | 位点级人类 M1 | HGSVC3 SNV+indel 对账 pooled match 10508 / graph_only 14025 / allele_mismatch 2369，正类 16394 负类 10508，`m1_train` 开；覆盖度仍未定义。去掉窗口 id 后合池 GBDT AUROC 0.596，仍低于类型基线 0.682，部署 type_snp | 通过（未部署更差的 GBDT） |
| 2026-11-21 | 18 株大肠杆菌 ML | 画布 M1 2335 条，负类 203 仍 < 300，`ecoli_m1_train` 关；GBDT AUROC 0.982 为探索。M2 22114×18，基因块 MLP 0.954 / 众数 0.937。对账表 match 531 不能当成训练负类。ecoli_ml 曾把人类 `m1_train` 写回关，已用 hgsvc3_snv.json 恢复 | 负类未过线，关口保持关 |
| 2026-11-25 | 续跑停止项 | GRU 24 epoch 带窗口检查点重跑；G8 sha256；I 任务单；J 笔记（无学号不排版）；GBZ 仍本机未取得，Actions 用 `PANLOOM_HPRC` | 进行中 |
| 2026-11-26 | GRU 24 epoch 全窗 | 合池 GRU 0.901 / 众数 0.904 / NN 0.988。GRU 减众数 −0.002，区间不含 0。C4、AMY1 略高于众数，MHC-II、LPA、KIR 低于众数。部署仍为 NN，未换指标 | 通过（未部署更差的 GRU） |
| 2026-12-01 | GBZ 占用 | Actions 切出五窗 thread 走法与 GBZ 节点占用；`sample_map` 为 not_obtained；MHC-II 追迹低于五窗最高值一半，标 incomplete。图页占用栏不涂 SV rGFA。覆盖度仍未定义 | 通过（未发明走法，未把占用涂到 SV 图） |
| 2026-12-01 | 规则放宽 | 允许本机下已核实 <50 MB 的 GIAB 高置信 BED；GBZ 仍只在 Actions。补强顺序见第 7 节 | 写入本文 |
| 2026-12-01 | GIAB + 频率着色 | BED GET 200，11494021 字节。五窗 overlap 写入 `giab_highconf.json`：C4 69489/70001，MHC-II 1169/90001，AMY1 33372/90001，LPA 82218/130001，KIR 0。位点级区内 4159 行（正 2881 / 负 1278）。区内 type_snp AUROC 0.609，GBDT 0.429，未部署、未开覆盖度关口。图画布频率着色改用 wave 气泡等位，不是走法 | 通过 |
| 2026-12-01 | 大肠杆菌区间覆盖 | 现有 17 份 PAF、1 kb 箱、leave-100kb-block-out。n=78914，正 9468，负 69446。GBDT AUROC 0.920，重复指示 0.540，众数 0.255。`ecoli_coverage_train` 开。事件级 `ecoli_m1_train` 仍关（负类 203）。构图 occupancy 来自同一批装配 | 通过 |
| 2026-12-01 | Mash 最近株 | mash 2.3 `-s 10000`，18 株 FASTA。非核心准确率 0.883，MLP 0.948，众数 0.931。未超过 MLP，仍部署基因块 MLP | 通过（未部署更差的 Mash） |
| 2026-12-01 | 单倍型注意力 | 首轮 tau 0.5–10 在分数距离上退化成众数（合池 0.933）。改网格 0.0005–0.01，C4 内层交叉验证选 tau=0.002。五窗合池 0.990，NN 0.988，众数 0.904。attention−NN 0.0027（0.0022–0.0033）不含 0，已部署注意力 | 通过 |
| 2026-12-01 | 走法三种抽法 | `pipeline/gbz_walk_methods.py` 记下 chunk_t / chunk_paths / gbwt_samples。本机无 GBZ，未执行 | 脚本已写，走法未取得 |
| 2026-12-01 | Playwright + 文档 | 联动 e2e 在 5192；CI web 跑 `e2e/link.spec.ts`。覆盖度/Mash/注意力数字进图页模型栏 | 通过 |
| 2026-12-01 | T1 M2 对账 | `human_m2.py --apply-attention` 读 `human_m2_attention.json` 写入 `human_m2.json` / `models.json`；部署 `attention`，页面与模型卡一致 | 通过 |
| 2026-12-01 | T2 注意力遮蔽 | 五窗随机 5/20/50% 注意力 0.995/0.995/0.995（NN 0.991）；连续 20% 0.992（NN 0.988）。C4 去近邻 1/3/5 注意力下降 0.003/0.008/0.014 | 通过 |
| 2026-12-01 | T3 图侧 M1 | 26902 行 leave-window-out，全特征 GBDT 0.798 vs type_snp 0.682，当时部署 gbdt 并打开 `coverage_m1_train`。随后消融见下行 | 通过（事后判定为频率混杂，已撤回） |
| 2026-12-01 | T3 消融 | 去掉 `{wave_af, n_alleles, missing_rate}` 后 GBDT 0.621，差 −0.061（−0.065–−0.056）不含 0，未超过 type_snp。freq_only 0.705；type_only 0.596。区内 minus_freq 0.604 vs 0.609。恢复 `type_snp`，`coverage_m1_train` 关。增益是 HGSVC3/队列可检出性，不是盲区 | 通过（未部署频率混杂模型） |
| 2026-12-01 | T4 产品检查 | 临时 venv `pip install -e .` 通过；各子命令 `--help` 通过；`serve --port 8099` health ok、C4 reconcile compared。`docker compose config` 通过；`docker compose build` 成功（nginx 401 未复现）。未跑 `compose up` | 通过 |
| 2026-12-01 | T5 清单 | `pipeline/data_manifest.py` 刷新 sha256；GIAB BED 已填；GBZ 仍 null；未跟踪 Mash sketches | 通过 |
| 2026-12-01 | T6 复验 | pipeline 125、web 49、Playwright `e2e/link.spec.ts` 10 通过。CHANGELOG 0.1.6 | 通过 |
| 2026-12-01 | T1 去混杂 M1 | wave_af≥0.05 全量 7516/7256，GBDT 0.779 vs type_snp 0.764，差 0.015（0.010–0.020）；≥0.10 差 0.006（0.001–0.011）。区内正类 236 未过 300，`coverage_m1_train` 关，仍部署 type_snp。箱内加权 0.684 vs 0.698 | 通过（未开覆盖度关口） |
| 2026-12-01 | T2 类型内 | 插入 GBDT 0.544（n=49）、缺失 0.413（n=221）、替换 43/0、complex 2022/0。类型内只留类型 0.5。合池无类型 0.980 重建类型。无稳健类型内信号。`ecoli_m1_train` 关 | 通过（负结果已记录） |
| 2026-12-01 | T3 额外株 | 新加 22 株完整基因组；1 kb 箱 n=102124，正 8950 / 负 93174。40 株 minigraph 超 40 分钟 skipped_timeout，事件级 n_neg 未取得。18 株结果未改 | 通过（图未重编） |
| 2026-12-01 | T4 复验 | pipeline 134、web 50、Playwright `e2e/link.spec.ts` 10 通过。CHANGELOG 0.1.7 | 通过 |
| 2026-12-02 | HG002 GIAB 自召回 | wave 样本 `HG002`（#1/#2）。真值 VCF HEAD 156252944 字节，`.tbi` 1657747，Range bytes，整文件不下，五窗 tabix 切片。区内标签 n=275（正 60 / 负 215）：C4 45/51，MHC-II 15/40，AMY1 0/11，LPA 0/113，KIR 0/0。未过 300/300，未训练，`hg002_m1_train` 关。这是构图成员自召回，不是群体覆盖度。pipeline 140、web 51、Playwright 10 | 通过（负结果已记录） |
| 2026-12-02 | HG002 扩窗自召回 | wave tabix 覆盖 22 条常染色体。5 Mb 高置信试点正 69 / 负 4058（13.8 / Mb），60 Mb 外推正 828，未停。扩窗 24 个 1 Mb 窗 + 五公开窗，合池正 459 / 负 23208。leave-chromosome-out：GBDT AUROC 0.897 vs type_snp 0.554，差 0.342（0.308–0.371）；SNV 0.886 / indel 0.815；去密度 0.501，塌到只留类型。`hg002_m1_train` 关，部署 `type_snp`。`coverage_m1_train` 未动。这是构图成员自召回，不是群体覆盖度。pipeline 146、web 51、Playwright 10 | 通过（负结果已记录） |
| 2026-12-02 | HG002 无标签邻接 | UCSC REST 29 窗（24×1 Mb + 五公开窗），整基因组未下。1 Mb 试点 chr2:56–57：sequence 1000157 字节（dna 1000000）、simpleRepeat 55276（199 条）、rmsk 440354（1434 条）、genomicSuperDups 289（0 条）。同批 459/23208 leave-chromosome-out。(1) A+D 0.623 vs type_snp 0.554，差 0.069（0.042–0.099）；(2) A+B+D 0.916；(3) A+B+C oracle 0.899；(4) 只留 D 0.616；(5) 只留 A 0.478。D−A 0.139（0.105–0.169）。SNV 0.546 / indel 0.833。A+D 组重要性 A 0.175 / D 0.825。`hg002_m1_train` 开，部署 A+D `gbdt`。`coverage_m1_train` 未动。构图成员自召回，不是群体覆盖度。pipeline 150、web 51、Playwright 10 | 通过 |
| 2026-12-02 | HG002 v2 | 65 窗 60470005 bp，n=61716（正 1075 / 负 60641）。A+D 0.647 vs D 逻辑回归 0.635，差 0.012（0.00017–0.026）。indel 0.834 部署；SNV 0.568 区间含 0 未部署。合池 `gbdt`。`coverage_m1_train` 未动。自召回不是群体覆盖度。数字 `human_m1_hg002_v2.json`。pipeline 157、web 51、Playwright 18 | 通过 |
| 2026-12-02 | M2 审计 | 近亲 408 对（327 跨折）。强制同折注意力 0.989 vs NN 0.986。稀有箱 0.448 < NN 0.541。置信 0.994 / 准确率 0.992。原 `attention` 部署仍有效。`human_m2_audit.json` | 通过（稀有箱负结果已记录） |
| 2026-12-02 | 缺陷审计 | `docs/audit-2026-12-02.md`。gitignore 扩窗标签；DATA_MANIFEST 补 GIAB VCF；catalog 补 NOTICE 来源。CI 全量 e2e 与 compose Python 3.13 未改。pipeline 157、web 51、Playwright 18 | 通过 |
| 2026-12-02 | T1 稀有位点混合 | 训练折 alt-AF 阈值 C4 内层交叉验证选定 0.005。合池 hybrid 0.99014 / attention 0.99034 / nn 0.98764 / majority 0.90366。配对 hybrid−attention −0.00020（−0.00029–−0.00012）不含 0；hybrid−nn 0.00250（0.00204–0.00300）不含 0。稀有箱 0.461 / 0.448 / 0.541（n=52023）。未超过注意力、稀有箱仍低于 NN，未部署。数字 `human_m2_hybrid.json` | 通过（负结果已记录，仍部署注意力） |
| 2026-12-02 | T2 Actions 大文件 | 红线 6：GBZ 与 40 株大肠杆菌可在 Actions runner 上下。`gbz-walks.yml` 增加 window=c4\|all、三种走法、20 MB 体积守卫、`PANLOOM_HPRC` 环境路径不是 Secret。新建 `ecoli-ext.yml` 写 `graph40_summary.json`，不覆盖 18 株结果。本机未跑 `gh workflow run`。YAML safe_load 通过；actionlint 因 Docker 引擎未开跳过 | 脚本与 YAML 已写，远程未触发 |
| 2026-12-02 | T3 复验 | pipeline 170、web 51、Playwright `e2e/link.spec.ts` 10 通过。CHANGELOG 0.1.12 | 通过 |
| 2026-12-03 | H2 Pages | `pages.yml` 用 `VITE_BASE=/panloom/` 构建。curl https://xyx-v.github.io/panloom/ 与 `/regions/c4.json` 均为 200。README 含 M0 | 通过 |
| 2026-12-03 | GBZ C4 走法 | `gbz-walks.yml -f window=c4`。首次 size guard 把空列表写成 `raise None`。修好后 https://github.com/XYX-v/panloom/actions/runs/46926713602 成功。`c4.methods.json`：chunk_t obtained、chunk_paths not_obtained、gbwt_samples obtained | 通过（chunk_paths 如实未取得） |
| 2026-12-03 | ecoli-ext | 三次失败。1) minimap2 标签 `he4a0461_4` 不存在 2) 无 numpy 3) 无 sklearn。未写出 graph40_summary.json，事件级 n_neg 未取得。18 株未改 | 未取得 |
| 2026-12-03 | C4 样本名 | vg v1.64.0。https://github.com/XYX-v/panloom/actions/runs/46932622924。`paths_list_metadata` / `gbwt_path_names` obtained：4 条 HG002#hap#chr6 路径（n_mapped 4，n_samples 1），contig 不是窗口 thread 映射。`chunk_gbwt_name` not_obtained（`--gbwt-name` 是输入；窗口 `.vg` 无 haplotype SAMPLE）。`find_paths_by` not_obtained（`vg find` 无 `--paths-by`；窗口子图无 haplotype SAMPLE）。界面未改 | 部分取得（只有 HG002 命名路径） |
| 2026-12-03 | M2 先验校正注意力 | C4 内层交叉验证选定 tau=0.002、beta=0、k=all、m=10。合池 0.99064 vs 注意力 0.99034 vs 最近邻 0.98764。配对 v2−attention 0.00030（0.00010–0.00052）不含 0。稀有 0.495 / 0.448 / 0.541。beta>0 与局部 k 未入选。部署 `attention_v2`。数字 `human_m2_attention_v2.json` | 通过 |
| 2026-12-04 | P0/P1 规模 | 五窗 `sites.json` 进 web（C4 464×970）。大肠杆菌 web 图 18 条有序 GAF 走法，均值 2210.67 节点/条。CFH 窗 extracted：30 节点 / 41 边；wave 等位 `not_obtained`（Docker 未开）。未编走法。pipeline 192、web 54、Playwright 12。CHANGELOG 1.5.0 | 通过（wave 如实未取得） |
| 2026-12-04 | P2 GBZ 节点走法 | C4 https://github.com/XYX-v/panloom/actions/runs/47282798625：1921 节点 / 434 条 P 线走法，7.1 MB。`window=all` 先 https://github.com/XYX-v/panloom/actions/runs/47285241665 因 20 MB 失败；shrink 后 https://github.com/XYX-v/panloom/actions/runs/47288947390 通过（`13a20f0`）。AMY1/KIR 走法列表 dropped_over_size。named_sample_paths=0。未编走法。CHANGELOG 1.5.1 | 部分取得（C4 有节点走法；大窗丢走法列表） |
| 2026-12-04 | P2 ecoli-ext | https://github.com/XYX-v/panloom/actions/runs/47282804645 成功 1h57m。`graph40_summary.json` graph finished（18874078 字节 / 40 FASTA）；n_neg 277 / n_pos 3132，未过 300。18 株未改 | 图取得；事件负类未过线 |

## 7. 补强步骤（2026-12-01）

1. HEAD 核实 GIAB BED，体积写入 `remote_probe.json`。通过后下载到 `overnight_raw/giab/`，切五窗写入 `results/human/giab_highconf.json`。
2. 人类 M1 覆盖度标签：高置信区域内的仅图/等位异为正类，一致为负类；区域外不进覆盖度训练。现部署的位点级 `type_snp` 先保留，直到新标签上的模型赢过它。
3. 大肠杆菌 minimap2 未覆盖区间当盲区；加菌株到负类 ≥ 300。
4. 大肠杆菌 M2 加 Mash 最近株，非核心单独评估。
5. 人类 M2 候选单倍型注意力，必须同时赢最近邻和众数才部署。
6. C4 一窗试按样本出走法。出不来写未取得。
7. SV 图用 wave 气泡等位频率着色，图例写明不是走法。
8. Playwright、CI e2e、`docker compose` / `pip install` 实测。
9. 文档与 `results/` 对账。
10. Pages 与 `v1.0.0`。
11. 论文和试用（缺模板/学号/名单就不做）。
