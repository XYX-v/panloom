# 评估口径

数字只引用 `results/`。关口由脚本写，不手改。

## 对账五类

`match + graph_only + linear_only + allele_mismatch + incomparable` 等于记录条数。人类窗口 SV 尺度 `match` 仍为 0，不当覆盖度。位点级 SNV/indel 对账写在 `results/human/hgsvc3_snv.json`，分层写在 `results/human/reconcile_strata.json`。公开窗 `reconcile.json` 可能截断；完整计数以分层文件为准。

## M1

正类 = `graph_only | allele_mismatch`。负类 = `match`。`incomparable` 丢掉。大肠杆菌事件级负类低于约 300 时 `ecoli_m1_train` 关闭。另有 1 kb 区间覆盖任务：正类是 minimap2 主比对未盖住至少一半的箱子，负类过 300 后 `ecoli_coverage_train` 打开；这不是事件级 match，也不替换类型诊断着色。人类覆盖度以 GIAB 高置信 BED 为准：区内才可比，区外不可比。`coverage_m1_train` 仍关：去掉 `{wave_af, n_alleles, missing_rate}` 后区内 GBDT 不能超过 `type_snp`。区内子集写在 `results/models/human_m1_coverage.json` 与 `human_m1_features.json` 的 ablation。人类位点级关口打开，部署 `type_snp`。全特征 GBDT 0.798 的增益来自频率/队列特征（freq_only 0.705，minus_freq 0.621），测的是 HGSVC3/队列可检出性，不是覆盖度或盲区标签。另有 HG002 GIAB 小变异真值对照 wave HG002 单倍型的自召回标签（区内、PASS、SNV+indel；缺失基因型丢掉）：扩窗后合池正 459 / 负 23208，leave-chromosome-out。含 wave/真值密度的 GBDT AUROC 0.897 vs type_snp 0.554，差 0.342（0.308–0.371），去掉密度后 0.501，塌到只留类型；该结果仍在 `results/models/human_m1_hg002.json`。同批行上无标签邻接特征：A+D AUROC 0.623 vs type_snp 0.554，差 0.069（0.042–0.099）；只留 D 0.616 vs 只留 A 0.478，差 0.139（0.105–0.169）；A+B+D 0.916；A+B+C oracle 0.899。SNV 0.546 / indel 0.833。`hg002_m1_train` 开，部署 A+D `gbdt`。这是构图成员上的图自召回，不是群体覆盖度；`coverage_m1_train` 不复用。数字见 `results/human/hg002_annot_probe.json` 与 `results/models/human_m1_hg002_clean.json`。v2 扩到 65 窗 60470005 bp，n=61716（正 1075 / 负 60641）。A+D GBDT 0.647 vs 最强基线 D 逻辑回归 0.635，差 0.012（0.00017–0.026）不含 0；indel-only 0.834 部署 `indel_gbdt`；SNV-only 0.568 vs repeat_rule 0.561，区间含 0，未部署。合池部署 `gbdt`。染色体 bootstrap 差的区间含 0。数字见 `results/models/human_m1_hg002_v2.json`。

## GBZ 占用

占用是 GBZ 窗口子图上 thread 访问的节点分类，写在 `results/human/walks/<id>.paths.json`。不能当成 SV rGFA 着色，也不能当成覆盖度。`haplotype_sum` 是 annotate 频率之和，对照的是同一次抽出的五窗最高值，不是公开样本数。`sample_map` 在只有 `thread_i` 时为 `not_obtained`。

## M2

按个体留出，同一人的两条单倍型不拆开。再按窗口内连续位点块留出。部署方法必须优于众数，且配对差的 95% 区间不含 0。更差的 GRU、nn_ls 只记探索。单倍型注意力在 Hamming 分数距离上须同时超过最近邻和众数才部署：首轮 tau 0.5–10 退化成众数（0.933）未部署；改网格后合池 0.990，已部署。审计：近亲 408 对中 327 对跨折；强制同折后注意力 0.989 vs NN 0.986；稀有箱注意力 0.448 低于 NN 0.541；原部署仍有效。数字见 `results/models/human_m2_audit.json`。稀有位点混合（训练折 alt-AF 阈值由 C4 内层交叉验证锁定为 0.005，稀有用最近邻、其余用注意力）合池 0.99014，注意力 0.99034，最近邻 0.98764。配对 hybrid−attention −0.00020（−0.00029–−0.00012）不含 0；hybrid−nn 0.00250（0.00204–0.00300）不含 0。稀有箱 hybrid 0.461 / 注意力 0.448 / 最近邻 0.541（n=52023）。未同时超过注意力和最近邻且各箱不掉点，未部署混合。数字见 `results/models/human_m2_hybrid.json`。先验校正注意力（C4 内层交叉验证选定 tau=0.002、beta=0、k=all、m=10）：合池 0.99064 vs 注意力 0.99034 vs 最近邻 0.98764。配对 v2−attention 0.00030（0.00010–0.00052）不含 0；v2−nn 0.00300（0.00256–0.00350）不含 0。稀有箱 0.495 / 0.448 / 0.541；中 0.828 / 0.806；常见 0.99447 / 0.99442。beta>0 与局部窗口未入选。合池超过注意力且稀有箱不低于注意力、中/常见无显著掉点，部署 `attention_v2`。数字见 `results/models/human_m2_attention_v2.json`。大肠杆菌 Mash 最近株必须在非核心基因上同时超过基因块 MLP 和众数才替换 MLP。
