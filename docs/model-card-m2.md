# Model card: M2

## 大肠杆菌基因有无补全

人类窗口此前单倍型走法为空，细菌矩阵仍保留为诊断。

## 数据
- 22114 个基因名 × 18 株，来自 `results/ecoli/pangenome.json`。
- 主划分：按基因在参考上的顺序分成五段，整段留出，再 leave-strain-out。
- 随机/连续遮蔽 30 次只作对照，不单独当作独立验证。

## 模型
- B0 其余株众数。B1 最近一株。B2 Li–Stephens。探索：MLP。

## 指标
- 基因块留出：MLP 准确率 0.954，众数 0.937。
- 非 core：MLP 0.948。
- Mash 最近株（mash 2.3，整份 FASTA `-s 10000`）：全基因 0.896，非核心 0.883。未超过 MLP，未部署。
- 随机 20% 配对差 0.017（0.016–0.018）。shell −0.002，cloud 0.022。

## 不适用
18 株仍远少于文献 20 株直系同源设定。基因块留出才是独立验证；随机遮蔽会把区间收得过窄。MLP 增益大约两个百分点，不能写成深度模型成功，也不能外推到人类走法。

## 人类等位补全（wave VCF）

等位来自同一张 Minigraph-Cactus 图的 wave VCF，不是独立线性集，也不是图走法。
划分：按个体留出（同一个体两条单倍型不拆开），窗口内位点按坐标五段整段留出。
部署方法：`attention_v2`。是否优于众数：True。 tau=0.002。first grid 0.5-10 degenerate (collapsed to majority, 0.933); regrid 0.0005-0.01 hybrid_threshold=0.005。 attention_v2 tau=0.002 beta=0.0 k=all m=10。

决策格子、测点预算和参考贡献来自 `pipeline/decision_c4.py` 对这套冻结权重的新推理，**没有重训**。C4 协议 `c4-decision-1.0`；MHC-II / AMY1 / LPA / KIR / CFH 协议 `m2-decision-1.0`（同一套阈值和折，k 网格随位点数延长）。决策包共六个窗口；本卡的位点块评估、合池与分窗准确率只覆盖 C4 / MHC-II / AMY1 / LPA / KIR 五窗。CFH（464×2481）直接套用冻结的 `attention_v2` 生成决策包，没有位点块分窗评估，也不在合池数字里。实现与冻结协议的差异见 `docs/decision-protocol-c4.md` §16。合池稀有箱 0.495 / 0.541（n=52023）不是任一窗口的决策数字。拷贝数为 null。只有内部 leave-individual-out，没有外部队列。不是临床结论。参考贡献的敏感性种子 `20261218` 再抽 64 个目标，与主抽重叠 17/64；各窗稀有 drop 的个体 Spearman 见 `results/decision/*/*.loo.json` 的 `sensitivity` 字段，六窗为 0.236–0.465；按人群分层重抽的结果在 `population_stratified` 字段，为 0.165–0.474。排名不稳定。

### 位点块留出准确率
- majority: 0.904（95% 区间 0.902–0.906），评分位点 9741822。
  - rare: 0.000（n=52023）
  - mid: 0.003（n=267838）
  - common: 0.929（n=9421961）
- nn: 0.988（95% 区间 0.987–0.988），评分位点 9741822。
  - rare: 0.541（n=52023）
  - mid: 0.809（n=267838）
  - common: 0.992（n=9421961）
- li_stephens: 0.980（95% 区间 0.979–0.981），评分位点 9741822。
  - rare: 0.544（n=52023）
  - mid: 0.793（n=267838）
  - common: 0.985（n=9421961）
- nn_ls: 0.987（95% 区间 0.986–0.987），评分位点 9741822。
  - rare: 0.549（n=52023）
  - mid: 0.809（n=267838）
  - common: 0.991（n=9421961）
- gru: 0.901（95% 区间 0.899–0.904），评分位点 9741822。
  - rare: 0.008（n=52023）
  - mid: 0.058（n=267838）
  - common: 0.925（n=9421961）
- attention: 0.990（95% 区间 0.990–0.991），评分位点 9741822。
  - rare: 0.448（n=52023）
  - mid: 0.806（n=267838）
  - common: 0.994（n=9421961）
- hybrid: 0.990（95% 区间 0.990–0.991），评分位点 9741822。
  - rare: 0.461（n=52023）
  - mid: 0.806（n=267838）
  - common: 0.994（n=9421961）
- attention_v2: 0.991（95% 区间 0.990–0.991），评分位点 9741822。
  - rare: 0.495（n=52023）
  - mid: 0.828（n=267838）
  - common: 0.994（n=9421961）

### 相对众数的配对差
- nn − majority: 0.0840（0.0817–0.0861）。区间不含 0。
- li_stephens − majority: 0.0762（0.0742–0.0782）。区间不含 0。
- nn_ls − majority: 0.0831（0.0812–0.0849）。区间不含 0。
- gru − majority: -0.0023（-0.0030–-0.0015）。区间不含 0。
- attention − majority: 0.0867（0.0845–0.0887）。区间不含 0。
- hybrid − majority: 0.0865（0.0849–0.0886）。区间不含 0。
- attention_v2 − majority: 0.0870（0.0854–0.0891）。区间不含 0。
- attention − nn: 0.0027（0.0022–0.0033）。区间不含 0。
- hybrid − attention: -0.0002（-0.0003–-0.0001）。区间不含 0。
- hybrid − nn: 0.0025（0.0020–0.0030）。区间不含 0。
- attention_v2 − attention: 0.0003（0.0001–0.0005）。区间不含 0。
- attention_v2 − nn: 0.0030（0.0026–0.0035）。区间不含 0。

### 去掉最近邻个体
- 去掉最近 1 个个体后 NN 准确率下降 0.0036。
- 去掉最近 1 个个体后注意力准确率下降 0.0030。
- 去掉最近 3 个个体后 NN 准确率下降 0.0086。
- 去掉最近 3 个个体后注意力准确率下降 0.0078。
- 去掉最近 5 个个体后 NN 准确率下降 0.0153。
- 去掉最近 5 个个体后注意力准确率下降 0.0137。
- 按可见位点 Hamming 距离取最近个体；被去掉的人两条单倍型都离开参考板。不重训 GRU。注意力泄漏对照与 NN 同一套去掉规则。

### 固定种子重训
- 两次 GRU 准确率 [0.9484450844256136, 0.9501447344943156]，绝对差 0.0016996500687019855，容差 0.02，通过=True。

### 遮蔽
- 窗口 c4, mhc-ii, amy1, lpa, kir，repeats=5。随机 5/20/50% 与连续 20%。
- Li–Stephens rho=0.05，在 all 位点块留出上从 rho_grid 选出。
- 数字在 results/models/human_m2.json 的 masks。

### 限制
- 矩阵与图同源，不能当成独立队列。
- GRU 低于位点块众数时不部署。注意力是按可见位点 Hamming 分数距离对其他单倍型做 softmax，必须同时超过最近邻和众数、且相对 NN 的配对区间在正侧才部署。nn_ls 是稀有变异位点用 Li–Stephens、其余用最近邻。稀有位点混合在训练折 alt-allele 频率低于阈值的位点用最近邻、其余用注意力；必须同时超过注意力和最近邻、配对区间不含 0、且稀有/中/常见箱都不掉点才部署。先验校正注意力用训练折等位频率把质量除以 prior^beta，可选局部窗口和最近 m 条单倍型；必须合池超过注意力且配对区间不含 0、稀有箱不低于注意力、中/常见没有显著掉点才部署。
- 近邻对照从参考板去掉最近 1/3/5 个个体，不重训 GRU 权重。
- 人类 m1_train 由位点级 SNV/indel 对账脚本写。覆盖度关口以 ml_feasibility.json 的 coverage_m1_train 为准。

### 部署方法遮蔽（注意力）
- 窗口 c4, mhc-ii, amy1, lpa, kir，repeats=5。随机 5/20/50% 与连续 20%。
- tau=0.002，来自 results/models/human_m2_attention.json。
- 数字在 results/models/human_m2_attention_masks.json。
- random:0.05: attention 0.995 / nn 0.991 / majority 0.905。
- random:0.20: attention 0.995 / nn 0.991 / majority 0.904。
- random:0.50: attention 0.995 / nn 0.991 / majority 0.905。
- contiguous:0.20: attention 0.992 / nn 0.988 / majority 0.905。

### 稀有位点混合

混合由 pipeline/human_m2_hybrid.py 写入 results/models/human_m2_hybrid.json。稀有位点由训练折 alt-allele 频率判定，不用测试真值。阈值只在 C4 训练折内层交叉验证上选。稀有位点用最近邻，其余用注意力。
阈值网格 [0.005, 0.01, 0.02, 0.05]，选定 0.005，内层准确率 0.9891831028390866。稀有方法 nn。tau=0.002（注意力锁定，不重选）。
合池 hybrid 0.9901359655552154 / attention 0.9903398125289299 / nn 0.9876381043083449 / majority 0.9036595497187742。评分位点 9741822。
配对 hybrid−attention -0.000203846973714354（-0.00028833379070452637–-0.0001232122664188432）；hybrid−nn 0.002497861246870778（0.002043932734015199–0.002999411902250961）。
- rare: hybrid 0.46110182427042934（n=52023），attention 0.4480354307841013，nn 0.5413887390294545
- mid: hybrid 0.8064894800369473（n=267838），attention 0.8064894800369473，nn 0.808880348637076
- common: hybrid 0.9941556951638103（n=9421961），attention 0.9944163419147517，nn 0.9919966938514924
超过注意力和最近邻且区间不含 0=否。各箱不掉点=否。部署=attention。Hybrid uses haplotype attention on sites whose train-fold alt-allele frequency is at or above the locked threshold, and nearest neighbor on rarer sites. The threshold is chosen by nested inner-individual CV on C4 train folds only. It replaces attention only if pooled accuracy beats attention and NN, both paired CIs exclude 0 on the positive side, and no rare/mid/common bin loses to either method. Li–Stephens was not retuned here; nn_ls already failed to beat NN.

### 先验校正注意力

先验校正注意力由 pipeline/human_m2_attention_v2.py 写入 results/models/human_m2_attention_v2.json。诊断：软投票时稀有 alt 的质量常小于 ref，argmax 会选 ref。尝试 score(allele)=mass/prior^beta，prior 只用训练折位点频率；可选局部窗口距离和最近 m 条单倍型。超参只在 C4 训练折内层交叉验证上选，不用测试真值。
网格 tau [0.002, 0.001, 0.005]，beta [0.0, 0.25, 0.5, 0.75, 1.0]，k ['all', '25', '50', '100', '300']，m ['all', '1', '3', '5', '10']。选定 tau=0.002，beta=0.0，k=all，m=10。内层准确率 0.9895595410750775。beta>0 与局部窗口未超过该组合的合池内层准确率；先验校正未入选，实际部署的是最近 m 条单倍型锐化。
合池 attention_v2 0.9906427080828771 / attention 0.9903398125289299 / nn 0.9876381043083449 / majority 0.9036595497187742。评分位点 9741822。
配对 attention_v2−attention 0.0003028955539471826（9.725276683458705e-05–0.0005189755278555076）；attention_v2−nn 0.003004603774532313（0.0025577623351563292–0.0035035953489864122）。
- rare: attention_v2 0.4951964670510289（n=52023），attention 0.4480354307841013，nn 0.5413887390294545
- mid: attention_v2 0.8280592460240235（n=267838），attention 0.8064894800369473，nn 0.808880348637076
- common: attention_v2 0.9944699458560925（n=9421961），attention 0.9944163419147517，nn 0.9919966938514924
近亲同折后 attention_v2 0.9896684628086392 / attention 0.9893143364679823 / nn 0.9863328813791183。合池超过注意力且区间不含 0=是。稀有箱不低于注意力=是。中/常见无显著掉点=是。部署=attention_v2。Prior-corrected attention divides haplotype-attention allele mass by train-fold allele frequency to the power beta. Distance may be restricted to visible sites within +-k of the masked site, and only the m nearest haplotypes may vote. Hyperparameters are chosen by nested inner-individual CV on C4 train folds only. It replaces attention only if pooled accuracy beats attention with a paired CI excluding 0 on the positive side, the rare bin is at least attention's rare bin, and mid/common do not lose to attention with a CI entirely below 0.
遮蔽（胜出超参，五窗，repeats=5）：
- random:0.05: attention_v2 0.9944940247727008 / attention 0.994765829956576 / nn 0.9908201192088648 / majority 0.9047042227932147。
- random:0.20: attention_v2 0.9944588750120199 / attention 0.9947384948639866 / nn 0.9908687737965035 / majority 0.9042426420908278。
- random:0.50: attention_v2 0.9943562458861271 / attention 0.9946161233080503 / nn 0.990652948015533 / majority 0.9048829990485061。
- contiguous:0.20: attention_v2 0.9917111466827294 / attention 0.9917902296175711 / nn 0.9881901884873002 / majority 0.9045008484234144。

## M2 审计

审计由 pipeline/human_m2_audit.py 写入 results/models/human_m2_audit.json。原部署数字仍在 human_m2_attention.json。
近亲：合池标出 408 对（切分到不同折 327）。距离阈值 0.0005154639175257732（最近邻中位 0.001107957631201815）。强制同折后注意力 0.9893143364679823 vs NN 0.9863328813791183，差 0.002981455088864024（[-0.0016138975379209617, 0.013778029941727324]）。
稀有箱合池注意力 0.4480354307841013（n_scored 52023），NN 0.5413887390294545。分窗见 json bins_per_window。
置信度=获胜等位的 softmax 质量。Brier/可靠性见 json。阈值表 n=9741822，整体准确率 0.9922068992843434，均置信 0.9943334329364677。
tau 在 C4 内层交叉验证选定（锁定 0.002），其它窗只做内层敏感性，不在测试折上重选。各窗内层最优见 results/models/human_m2_audit.json 的 tau_sensitivity。
测试折：Tau was chosen by nested inner-individual CV on C4 outer-train haplotypes; outer test haplotypes of a given C4 fold were not scored in that fold's inner loop. The single locked tau is then applied once to all windows' test folds. This audit's per-window tau grid uses the same inner-train protocol and does not retune on test. Site-block test metrics are a single evaluation, not a selection loop.。原部署声明仍有效=是。Original leave-individual-out split still satisfies the deploy rule in human_m2_attention.json.
