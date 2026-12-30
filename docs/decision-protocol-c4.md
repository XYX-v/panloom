# C4 决策台协议（v1.0）

- 状态：v1.0 已冻结。实现以 §13 为准；正文若与 §13 冲突，以 §13 为准。**实现与冻结原文不一致之处（CFH、`*` 等位、人群表、目标抽取、选点规则）记录在 §16，阅读结果以 §16 为准**
- 日期：2026-12-17
- 范围：C4 的难位点补全决策；先 C4，再铺到有 M2 矩阵的另外四个窗口（现已覆盖含 CFH 在内的六个窗口，见 §16）
- 不在本轮：全量 GBZ 的 thread↔sample 映射、M1 重训、E. coli 主线、全窗口基因层、临床解读
- 相关：`docs/ui-review-2026-12-16.md`、`docs/model-card-m2.md`、`results/models/human_m2_attention_v2.json`、`results/models/human_m2_audit.json`

> 本协议只定义产出与判定规则；**不训练任何模型**。为得到逐位标签和 k-sweep 需要新的**推理/评分**（冻结权重、冻结折），这不等于重训。所有新产出必须带 `generated_by` / 输入哈希 / 模型版本 / 折 / 协议版本。

---

## 0. 一句话目标

从 C4 的 464 条单倍型 × 970 个位点出发，回答三个可操作的问题：

1. **哪些位点/等位可以省掉分型**（可补），哪些稀有/低可靠，哪些参考面板里根本没有；
2. **如果只分型 k 个位点，能补到什么程度**，推荐哪一组位点；
3. **拿掉哪条单倍型/哪个个体，稀有箱掉得最多**（参考面板的优先级）。

C4 的数据决策归数据，图只是背景；`thread_i` 继续 `SAMPLE not mapped`。

---

## 1. 已知事实与数据单位（实现前先核对这些）

| 项 | 事实 | 来源 |
|---|---|---|
| C4 矩阵 | 464 条单倍型 × 970 个位点 | `web/public/regions/c4.sites.json` |
| 样本数 | **232 个样本**（464 条是 2 条 hap/样本） | `results/c4/alleles.json` 的 `sample_count=232`、`individual_count=232` |
| 样本名单 | wave VCF header 有 232 个样本，含 `CHM13` | `results/human/wave_vcf_header.json` |
| GBZ 样本 | GBZ sample 列表为 231 个，是另一套对象；**不得**当作 thread→sample 映射 | `results/human/gbz_samples.json`、`SAMPLE not mapped` |
| 等位编码 | `calls` 是每个 hap 的等位编码串，**不是纯二倍体 0/1**：还包含 `2–9`、`A–Z`、`*`；“`.`” 是缺失 | `results/c4/alleles.json` / 实际值 |
| 频率分箱 | 按“真实等位在训练折的频率”分：`<0.05` rare、`<0.20` mid、`≥0.20` common | `pipeline/human_m2.py:312-318, 384` |
| C4 相关 | 232 个体；C4 有 159 对 related pairs、130 对跨折 | `results/models/human_m2_audit.json` |
| CPU 参考 | C4 的 v2 稀有箱（per-window）是 attention_v2 `0.6883`、NN `0.7079`，n=3,758；**不是**合池的 `0.495/0.541`（n=52,023） | `results/models/human_m2_attention_v2.json.per_window.c4` |
| 遮蔽数据 | 只有 `random:0.05/0.20/0.50` + `contiguous:0.20`，5 repeats；per-window 的 mask 结果只有 `attention`（不是 attention_v2）；v2 的 masks 是合池的 | `results/models/human_m2_attention_masks.json`、`human_m2_attention_v2.json` |
| 逐位预测 | 现有公开 JSON 中**未找到** 970 位的逐位 OOF 预测；`m2_preview` 只有 7 个 bubble 的预览 | `web/public/regions/c4.m2.json`、`results/c4/m2_preview.json` |
| M2 窗口 | 5 个：`c4, mhc-ii, amy1, lpa, kir`；CFH**没有** M2 矩阵（`cfh.alleles.json` 空）；CFH 现有决策包，仍无 M2 分窗评估，见 §16 | `human_m2_attention_v2.json.per_window`、`web/public/regions/cfh.alleles.json` |
| 模型状态 | attention_v2 是部署到格子上的；Li–Stephens、hybrid、GRU 等只在模型卡/对照里，标未部署 | 模型卡 |

### 1.1 必须遵守的单位规则

- **统计单位是单倍型**（464 hap），**人群/个体单位是样本**（232）；人群统计必须按样本去重，不能把 232 个个体当成 464 个独立样本。
- **目标单倍型**的参考面板 = 去掉该个体（两条 hap 都去掉）之后的 **462** 条 hap（231 个个体）；不要只去掉一条 hap，也不要写成 463。
- 目标等位 = `calls` 中该 hap 在该 site 的字符；缺失 `.` 不是“没有等位”。
- 等位是多等位的：一个 site 可以有多个 `alt`（C4 的 SV 位点很长、等位很多），每个等位都要独立标注；不能折叠成 0/1 后再说“面板里没有”。
- 现有页面图例只写 `0 / 1 / 缺失`，与 C4 的实际编码不一致；决策台的图例/编码必须先统一，且明确 `*` 等特殊等位的含义（来自 `wave_alleles.py` 的编码，不能当作缺失）（实现口径见 §16）。

---

## 2. 术语（实现和 UI 文案都用这一套）

| 术语 | 定义 |
|---|---|
| **参考单倍型面板** | 当前用于补全的 464 条 hap（232 样本）；在留出评估中为去掉目标个体的 **462** 条 hap（231 个个体） |
| **测点集合 / typing panel** | 实际要直接分型的 k 个位点；**不是**参考单倍型面板 |
| **目标位点/目标等位** | 被评估的一个 cell：目标 hap 在某 site 上的真实等位 |
| **单点留出** | 把目标 hap 在该 site 的等位遮掉，其余位点可见；参考面板去掉目标个体。A 的标签用它 |
| **测点预算曲线** | 只观察 k 个测点，其余位点补全；B 的曲线用它 |
| **参考贡献** | 从参考面板里去掉某个个体/单倍型，在固定目标集上稀有箱的下降；C 用它 |
| **面板里没有** | 去掉目标个体后，参考面板里该等位 0 次出现（观测到的情况下）；**不是**测点集合里没有 |
| **SAMPLE not mapped** | 图上 GBZ `thread_i` 没有样本名；本轮不做 thread→sample；与矩阵的样本名无关 |

---

## 3. 三个实验，分开做

| 实验 | 回答的问题 | x 轴/单位 | 模型 | 现有数据 |
|---|---|---|---|---|
| **A 逐位/逐等位标签** | 这个位点/等位能不能省掉直接分型 | cell（目标 hap × site） | deployed `attention_v2`；A 用单点留出 | 需要新推理（逐位 OOF）；现有只有聚合 |
| **B 测点预算曲线 + 推荐** | 只测 k 个位点能补多少，测哪些 | k = 直接分型的位点数 | `attention_v2`；选择规则在训练折内 | 需要新推理；现有 masks 只有 4 个协议且是随机子集 |
| **C 参考贡献/留一** | 拿掉哪个个体/hap 对稀有箱伤害最大 | 个体（主）/hap（次） | `attention_v2`；固定目标集 | 需要新推理（改参考面板） |

**硬规则：**

- 现有的 `random:0.05/0.20/0.50` 与 `contiguous:0.20` 曲线只能作为“**随机遮蔽鲁棒性**”的模型卡基线，**不能**改个 x 轴就叫“测点预算曲线”。它只有 4 个 protocol、3–4 个 x 值，而且是随机子集；不是选定 panel。
- 现有 v2 的 masks 是合池的，per-window masks 只有 attention；C4 的 v2 逐位/分窗口 mask 需要新推理。若不做新推理，只能用 C4 的 site_block 聚合数，那就没有 A/B/C 的逐位证据，不能把标签叫“可补/不可靠”。
- 三种实验的模型都冻结；A/B/C 只是改变“哪些位点可见 / 参考面板成员 / 目标集”，不改变权重，不重新拟合频率先验之外的东西。频率先验必须来自训练折（沿用现有 folds 的定义）。
- 新推理结果文件必须体现：模型权重版本、折的定义、`tau/beta/k/m`、随机种子、缺失处理、C4 的 per-window 结果，以及“未重新训练”。
- 所有 C4 数字用 **C4 per-window**，不得用五窗口合池。合池值只放在模型卡的对照区。

---

## 4. 实验 A：逐位/逐等位决策标签

### 4.1 评估协议（建议）

- 目标个体按现有 M2 的 **leave-individual-out** 折留出（232 个体；同一人的两条 hap 一起留出）；参考面板为该个体之外的 **462** 条 hap。
- 对每个目标 cell：把该 cell 的等位遮掉，其余 969 个位点可见，用冻结的 `attention_v2` 预测该位点的等位。
- **不训练**；不重新选 `tau/beta/k/m`。
- 证据按 `(site, allele)` 聚合（同一 site 的同一等位跨目标个体/多折），报告 `n`、`correct`、accuracy、CI（Wilson 或 bootstrap by individual）。
- 主标签用单点留出；另做 **20% 随机遮蔽** 与 **site-block** 的敏感性分析，报告数值但不替换主标签。相关个体的折用 relatedness-constrained 结果做敏感性检查。
- 如果单点留出的计算量不可接受，先报告“20% 遮蔽下的标签”并把名称改成 `imputable_under_20pct`，**不要**直接叫“可补”。优先级：先做单点留出；预算不够再报告降级版本。

### 4.2 标签定义（三分类 + 一个质量位）

对每个有真实观测的目标 cell：

| 标签 | 条件（按顺序判定） |
|---|---|
| `absent_in_panel`（面板里没有） | 去掉目标个体后，参考面板里目标等位的观测次数 = 0（参考缺失不算 0；参考缺失过多 → `not_evaluable`） |
| `rare_unreliable`（稀有不可靠） | 等位存在，但（训练折真实等位频率 < 0.05）或（参考观测次数 < 5）或（单点留出准确率 < 0.95 / CI 下界 < 0.90）；任一满足即保守标此 |
| `imputable`（可补） | 等位存在，频率 ≥ 0.05，参考观测次数 ≥ 5，单点留出准确率 ≥ 0.95 且 CI 下界 ≥ 0.90 |
| `not_evaluable`（质量位） | 目标缺失、参考观测不足（建议 <10 个观测）或缺失率过高（默认 >50%）；**不是三分类中的一种**，label 置 null / `quality` 标记 |

默认阈值（可调，但要在协议里冻结并做敏感性分析）：

- 频率：沿用 `pipeline/human_m2.py` 的 `rare <0.05 / mid <0.20 / common ≥0.20`；按**真实等位**的频率计，不按 site MAF。
- 最小参考观测 ≥ 5（可评估性至少 10 个观测）。
- 准确率 ≥ 0.95、Wilson/Clopper-Pearson 下界 ≥ 0.90。
- 缺失率 > 50% → `not_evaluable`。

> 说明：`rare_unreliable` 在实现上就是“有，但低可靠”，可能包含 mid/common 中准确率不达标的等位；UI 中文可显示“稀有/低可靠”。

### 4.3 逐格 vs 位点

- **主产出是逐格**：464×970 的每个 cell 有目标等位与标签；同时每个 site 给等位级别的 count/accuracy。
- C4 是多等位 SV 矩阵：一个 site 可能有多个 alt，不能给整站一个标签；如果 UI 必须要一个 site badge，建议用“该 site 的非参考等位中是否含 absent / rare_unreliable / 全部 imputable”的计数徽标，**不要**用一个标签掩盖等位差异。
- 多等位、`*`、长 alt、缺失：沿用 `wave_alleles.py` 的编码；标签必须能处理全部等位（实现口径见 §16）。当前页面只画 0/1 的图例需要补齐。

### 4.4 标签输出（每个 cell）

至少字段：

- `hap`（如 `HG002#1`）、`site_index`、`allele`、`label`、`quality`、`reason`；
- 对应 `(site, allele)` 的 `ref_freq`、`ref_count`、`n_ref_obs`、`missing_frac`、`accuracy`、`ci`、`n_eval`；
- 训练折/测试折标识、模型、协议版本。

### 4.5 新样本与外部性

- 标签只对 **464 参考面板内的等位** 成立。新样本可以带有参考面板没有的等位：那类 cell 在分型前无法判定，必须标“可能 unseen”；决策台不得承诺新样本的准确率等于 464 内部留出。
- 不提供临床解释；`rare_unreliable`/`absent_in_panel` 只是参考面板的统计判定。

---

## 5. 实验 B：准确率对位点数 + 推荐测点

### 5.1 定义

- 目标个体按现有 leave-individual-out 折留出；参考面板 = 该个体之外的 232 个体中的其余个体。
- **k = 该目标样本中直接观察到的位点数**（“测点”），其余全部补全；不是“参考面板里有多少可见位点”，也不是“mask 了多少”。
- 用 `attention_v2`，冻结权重；只改变可见位点集合（相当于推理时 mask 掉其余位点）；不重训。
- 三个层都要报：overall、mid、rare（按真实等位频率分箱，沿用 M2 定义），另可报常见/稀有 cell 的 n。
- k 的网格：建议 `k = 0, 10, 25, 50, 100, 200, 400, 800`（C4 共 970；k=0 用 majority/NN 作为退化基线；k=970 为全观测上界）。最终网格可加粗/删点，但必须报告 n 与 CI。
- 评估必须 **held-out individuals**；不能在同一批个体上选点又评估。

### 5.2 测点选择规则（必须明确，不能用随机遮蔽代替）

至少两组：

1. **随机 k 基线**：随机选 k 个 site（固定种子、多次重复）；这是“任意测 k 个”的基线。
2. **选择 panel**：只在训练折个体上选择，按目标函数（见 5.3）选；在留出个体上评估。方法可以是贪心前向选择（每次加入使目标函数最大/损失最小的 site）或等价的可解释规则；必须记录选择稳定性（bootstrap/不同折）。

**必须位点（mandatory）**：

- A 中 `absent_in_panel` 与 `rare_unreliable` 的等位，若目标是捕获它们，应直接分型；它们不应当被“补全”当作可省项。
- 因此推荐集合建议分两部分：
  - `must_type`：所有含 absent/不可靠等位的 site（按 site 汇总；在 UI/JSON 中列明）；
  - `anchors`：为补全其余位点而选的 k 个高信息位点。
- 预算 k 要明确是“总测点数”还是“anchors 数”：协议建议 **`total_typed_sites = |must_type ∪ anchors|`**，曲线 x 轴用这个总测点数；同时报告 `|must_type|` 与 `|anchors|`。如果预算小于必须位点数，报告覆盖的必须位点比例与剩余不可补风险。
- 如预算极紧，优先保 rare/absent（因为它们是硬缺口）还是保 overall，是产品目标；**不能隐瞒**。至少给两个目标的结果：`overall` 与 `rare-aware`。

### 5.3 目标函数

- 默认至少两条曲线：**overall** 与 **rare**；推荐集合分别按对应目标给出。
- `rare-aware` 目标可用“在 rare 不显著下降的约束下最大化 overall”或“直接最大化 rare”；具体权重/约束在协议中冻结。
- 报告：每个 k 的 overall/mid/rare 准确率、n、CI；随机基线 vs 选择 panel；与“全观测（k=970）”和“无分型（k=0）”比较；最好给配对的 per-individual 差值与 CI。
- 不把“5/20/50% 随机遮蔽”重画成这个曲线；它是另一条 missingness robustness 曲线，放在模型卡或决策台的“稳定性”折叠里，并注明协议。

### 5.4 推荐位点输出

- 至少一个**默认推荐集合**与一份可复现的构造过程：site 坐标、site id、bubble id（若有）、等位/频率/标签、选择原因/排名、是否 `must_type`、所属基因（若在 C4 基因层）。
- 预算相关：给 k=50/100/200 等的推荐集合或 Pareto 曲线；不要只给一个没有依据的“最优 k”。C4 pilot 建议默认展示 k=100 与 k=200 两档（具体以曲线为准），并允许按预算读任意 k。
- 输出格式：JSON + BED/TSV（便于直接做 panel），带 `protocol_version`、seed、folds、模型。
- 推荐的**适用边界**：`基于 464 hap 参考面板；新样本的 unseen allele 不在保证内`；不构成临床 panel 建议。

### 5.5 现有数据的缺口（必须显式说明）

- `human_m2_attention_v2.json.masks` 是合池的；per-window masks 只在 `human_m2_attention_masks.json` 且方法为 attention（不是 v2）。因此 **C4 v2 的 per-window、逐位/逐 k 结果需要新推理**。
- 现有 `random:0.05/0.20/0.50` + `contiguous:0.20` 不足以画 k 曲线；不要把它们包装成 B。

---

## 6. 实验 C：参考贡献与留一优先名单

### 6.1 定义（要与“删除自己后看自己”区分）

对候选 X（**个体**为主单位；两条 hap 一起），衡量“X 在参考面板里对别人有多重要”：

- 目标集 `T`：固定为不包含 X 的留出个体集合（建议全体 232 个体中排除 X；或预先冻结一个 50–100 个体的验证集，报告抽样）。
- 对每个目标个体 Y ∈ T：参考面板 = 其他个体去掉 Y（标准 leave-individual-out）；比较 `含 X` 与 `不含 X` 两种面板下对 Y 的 rare 箱准确率。
- 指标：`rare_accuracy_drop(X) = acc(panel含X) − acc(panel不含X)`，在目标集上聚合；另报 overall/mid、受影响的 cell 数、X 的 private rare allele 数、X 的 population、relatedness 组。
- **不要**把 X 自己作为目标：那会把“X 自己的等位丢失”混进“X 作为参考的价值”。
- 如果计算量太大：先冻结一个较小的目标集（如 50 个个体）或先只评 rare 位点；在协议中写明并做敏感性分析。不能改定义后仍用“留一”这个词。

### 6.2 单位与排序

- 主排序：**个体级**（加测一个人得到两条 hap）；次排序：hap 级。
- 相关个体：使用 `human_m2_audit.json` 的 relatedness 结果（C4：159 对 flagged、130 对跨折）；若 X 和面板里已有近亲，X 的 unique rare alleles 可能已被覆盖，排名会偏低——报告这一效应，至少把 relatedness 字段放在表里。
- 同时给 `private rare alleles`（只被 X 携带的稀有等位数量）和 `rare_accuracy_drop`；两者不一致时解释。
- 解释：这个排名回答“参考面板中谁最重要 / 失去谁伤害最大”。**它不是**“应该新测谁”的直接答案；如果目的是后者，还要加“人群覆盖/代表不足”维度（见 §7）。UI 文案要写清楚。

### 6.3 输出

- `c4.loo.json`：每人/每 hap：`private_rare_alleles`、`rare_accuracy_drop`、`overall/mid` 变化、受影响 site/cell 数、population、relatedness、`n_target`、CI、固定目标集说明、模型、seed。
- 排序表可分「按 rare drop」与「按 private rare allele」两列；不要只给一个无解释的 rank。

---

## 7. HPRC 样本人群表接入

- 文件：HPRC 公开 sample 表（很小），记录 URL、版本/日期、字段名、下载哈希；只取需要的列（sample、population/ancestry、sex、family_id 若有）。
- 矩阵是 hap 级：`HG002#1` → 样本 `HG002`；按 sample 匹配；**两组 hap 共享一个样本级标签**。
- 232 个样本逐一核对：匹配 / 未匹配 / 别名歧义。`CHM13` 在 wave header 里，但 GBZ 的 sample 列表是 231 个（与 wave 的 232 个不一致；预览里未列出 CHM13）；**先核对它是否在 HPRC 表/GBZ 列表中**，否则标 `unmatched`/`reference`，不硬套。
- 匹配规则：精确匹配；不模糊、不编；若必须用别名（如 `NA24385` vs `HG002`），用官方 crosswalk 并记录版本；否则 unmatched。
- 报告：样本级/ hap 级匹配率、每 population 的样本数（不是 hap 数）、unmatched 清单、字段是 `population` 还是 `ancestry`（照抄，不推断遗传祖先）；不要把 HPRC 元数据说成“遗传祖先检测”。
- 这群人的统计：个体级 (232) 计数；不要用 464 作为独立样本；relatedness/family 可辅助 LOO 分组。
- 若 HPRC 表覆盖不足（例如只覆盖部分样本），决策台的 population 视图必须显示覆盖率和未匹配；不能用未匹配样本去“补”人群。

---

## 8. C4 基因层与拷贝数

### 8.1 GENCODE 轨道

- 冻结 GENCODE 版本与 build（GRCh38，与 C4 窗口一致）；记录 release/文件名/哈希；坐标基准与窗口（1-based）对齐。
- 目标四个基因：C4A、C4B、CYP21A2、TNXB；**同时**淡色显示窗口内其他重叠基因/假基因（CYP21A1P、TNXA、C4A-AS1、C4B-AS1 等），否则只画四个会误导。目标四个高亮，其余低对比。
- 窗口外延伸的基因显示截断；未覆盖部分不画。
- 位点到基因：按 GENCODE 坐标做 interval overlap；显示 gene name、strand、exon/intron 重叠（至少 gene 级；位点是否落在 exon 可作为标记）。不要用“基因重叠”推断拷贝数。
- C4A/C4B 高度相似：基因模型可能重叠/模糊；在 UI/说明中明确“gene overlap ≠ copy number”，不写临床结论。

### 8.2 拷贝数（仅在核对上时报告）

- 必须有一份公开小表，满足：能对上 C4 的 232 样本 / 464 hap 的 ID；build 一致（或说明 liftover）；定义明确（C4A/C4B 基因拷贝 vs RCCX 模块 vs exon）；授权/版本可引。
- 先定“核对上”的阈值（例如：交叠样本 ≥ N、同单位、一致率 ≥ 阈值），再计算；报告匹配数、一致率、不一致样本清单；不一致就退回“仅基因重叠”。
- 单位：若表是 diploid sample 级，**不能**拆成 hap 级 CN；只显示 sample 级并注明；若表是 hap 级，才可逐 hap 显示。
- **核对不上**：`cn: null`，只显示基因 overlap；不留空、不推断。
- 不做临床解读；CN 为研究引用。

---

## 9. 模型、对照与范围红线

- **部署到决策格子的唯一模型**：`attention_v2`（C4 per-window）；A/B/C 的标签、曲线与排序都只用它。
- `Li–Stephens`、`hybrid`、`GRU`（以及 NN/majority 等基线）只作为**模型卡/对照数字**，标明“未部署到格子”；不要用它们产生 A 的标签或 B 的推荐。
- **不重训**任何 M2 模型；A/B/C 是新推理/评分，模型卡要更新一句“决策输出为冻结模型的新推理，不是重训”。
- `M1` 不重训；不进决策主线；保留为档案/附录，不把 M1 数字当补全决策证据。
- `E. coli` 不进主线；保留档案。
- 全量 GBZ 不进本轮：`thread_i` 继续 `SAMPLE not mapped`；不做 thread→sample。矩阵的 232 样本与 GBZ 的 231 样本是两套对象，禁止在 UI 里暗示一一对应。
- CFH 没有 M2 矩阵：本轮不做 CFH 的 A/B/C；C4 之后能铺的是 `mhc-ii, amy1, lpa, kir` 四个窗口（若后续补出 CFH 的 wave alleles/M2 再另开）。CFH 现已纳入决策包，见 §16。
- 所有对外数字仍只来自 JSON；不写临床声明；研究/教学用途。

---

## 10. 产出文件与 schema 草案

建议路径（先 `results/decision/c4/`，再导出到 `web/public/decision/c4/`）：

| 文件 | 内容 |
|---|---|
| `c4.samples.json` | 232 样本 / 464 hap；HPRC 表版本、匹配率、population、unmatched、family/relatedness、CHM13 状态 |
| `c4.labels.json` | 逐格标签与证据；site/allele 聚合；质量位；模型/折/阈值/协议版本 |
| `c4.typing_panel.json` | k 曲线（overall/mid/rare，随机 vs 选择，CI）；must_type；推荐 panel（overall / rare-aware）；k 值与预算定义 |
| `c4.loo.json` | 个体/hap 级参考贡献；private rare allele；population；relatedness；目标集与 CI |
| `c4.genes.json` | GENCODE 版本、基因区间、位点 overlap、CN（仅当验证）与来源 |
| `c4.provenance.json` | 输入哈希（sites/alleles/samples 表/GENCODE/CN 表）、模型版本、折、seed、协议版本、生成时间、`generated_by` |

### 10.1 schema 草案

```json
{
  "protocol_version": "c4-decision-1.0",
  "region": "c4",
  "generated_by": "pipeline/decision_c4.py",
  "model": { "name": "attention_v2", "tau": 0.002, "beta": 0.0, "k": "all", "m": "10", "trained": false },
  "split": { "unit": "individual", "n_individuals": 232, "n_haplotypes": 464, "relatedness_constrained_checked": true },
  "reference_panel": { "n_haplotypes": 464, "leave_out": "target_individual" },
  "sites": [
    {
      "site_index": 0,
      "pos": 31980027,
      "ref": "A",
      "alt": ["G"],
      "alleles": [
        { "allele": "0", "ref_count_train": 450, "ref_allele_freq_train": 0.97, "n_ref_obs": 462, "accuracy": 0.99, "ci": [0.98, 0.995], "label": "imputable" }
      ],
      "gene_overlap": ["C4A"]
    }
  ],
  "cells": {
    "haplotypes": ["CHM13#1", "..."],
    "labels": ["IIRA...", "..."],
    "quality": ["....", "..."]
  },
  "quality_legend": { "I": "imputable", "R": "rare_unreliable", "A": "absent_in_panel", "?": "not_evaluable" }
}
```

说明：

- 逐格 label 用短编码串（每 hap 一条 970 字符字符串）；完整证据放在 site/allele 聚合里，避免把 464×970 的浮点全塞进 JSON。
- 误差/缺失必须显式；不可评估 cell 的 label 置 `?`，不要冒充 `A`。
- 所有新文件加 schema 测试；`generated_by`/hash 不可省。

---

## 11. 验收测试（最低）

1. `c4.labels.json`：464×970 cell；`I/R/A/?` 覆盖全部；计数与 `sites/alleles` 汇总一致；无 `A` 被判定为 `缺`. 缺失 `.` 与 `*` 分开；多等位不折叠成 0/1。
2. 每个 `A` 标签在留出参考面板中确实 0 次观测；每个 `I` 的 accuracy/CI/计数满足阈值；`R` 的 reason 可追溯。
3. 所有 C4 决策指标为 `per_window.c4` 或新推理的 C4 结果；与合池 `0.495/0.541` 不混用；代码/测试断言禁止 C4 输出引用 `bins` 合池 rare。
4. `c4.typing_panel.json`：k 曲线含 n/CI；random 与 selected 都报；`must_type` 与 `anchors` 分开；预算总数定义一致；选择只在训练折内；无测试集选点。
5. `c4.loo.json`：目标集固定；目标集不含被移除个体；个体级与 hap 级都标注；relatedness/population 可追溯；没有用“移除自己、评自己”的结果冒充参考贡献。
6. 样本表：232 样本；haplotype=464；匹配/未匹配报告；CHM13 明确状态；population 字段原样；没有用 464 作独立样本做人群统计。
7. 基因层：GENCODE 版本/坐标；四个目标基因 + 其他重叠；CN 仅在验证通过出现，否则 `cn: null`；单位与样本/ hap 匹配。
8. 范围：无 M1 重训、无 E. coli 主线、无全量 GBZ 映射、无 CFH 决策（CFH 现已纳入，见 §16）；`thread_i` 仍标 `SAMPLE not mapped`；Li–Stephens/hybrid/GRU 不出现在逐格标签/B 推荐里。
9. 复现：从输入 + 冻结模型 + seed/folds 能重跑出相同结果；文件带版本/哈希；测试通过。
10. 文档：本协议中的阈值为可调参数；任何改动必须改协议版本并做敏感性报告，不能只改实现不改文档。

---

## 12. 实施顺序（C4 pilot 的 Definition of Done）

1. **数据确认**：HPRC 样本表（版本/字段）、232 样本映射；GENCODE 版本；CN 小表候选；多等位编码规则。
2. **C4 逐位推理**：冻结 attention_v2；leave-individual-out；单点留出；导出逐位 OOF；生成 A 标签 + 证据。
3. **B 预算曲线**：k-sweep；随机基线 + 选择规则（nested CV）；must_type/anchors；推荐集合；CIs。
4. **C 参考贡献**：固定目标集；个体级 LOO；private rare；relatedness/population；计算预算评估。
5. **基因/CN**：GENCODE overlay；若公开表通过验证则 CN，否则仅 overlap。
6. **冻结数据与 UI**：`results/decision/c4/` → `web/public/decision/c4/`；决策台显示 A/B/C 三块 + 边界；验证测试。
7. **再谈铺开**：另外四个 M2 窗口（`mhc-ii, amy1, lpa, kir`）；CFH 仅在有 M2 数据后再进（现已纳入，见 §16）。

**C4 pilot 的 DoD**：上述验收 1–10 全通过；文档说明“新推理、不重训”；能在决策台看到 C4-specific 的 A/B/C；能从数据追溯到模型卡/JSON；没有新临床声明。

---

## 13. 冻结决定（v1.0）

种子一律 `20261217`。敏感性重复用 `20261218`。CI 一律按**个体**重抽样，不把 464 条 hap 或同一位点上的格子当成独立样本。

1. **阈值，接受。** 判定顺序固定为：
   - `not_evaluable`：目标等位是 `.`，或该位点缺失率 > 50%，或去掉目标个体后参考面板的非缺失观测数 < 10。
   - `absent_in_panel`：可评估，且目标等位在这 462 条里出现 0 次。
   - `imputable`：可评估，且训练折该等位频率 ≥ 0.05，且该等位参考次数 ≥ 5，且单点留出准确率 ≥ 0.95，且个体 bootstrap 95% CI 下界 ≥ 0.90。四条同时成立。
   - 其余可评估格子是 `rare_unreliable`。
   - Bootstrap：1000 次，个体为重抽样单位，下界取 2.5 分位。频率分箱仍是 rare < 0.05、mid < 0.20、common ≥ 0.20。主标签用这组阈值。另报一组 0.90 / 0.80 的计数作敏感性，不替换主标签。
2. **A 的定义是单点留出。** 只遮目标位点，其余 969 个可见。实现用与这个定义相同的一次距离计算（从全可见距离里去掉该位点），不要对 970 个 mask 各跑一遍全量前向。20% 遮蔽不能作为开工方案。只有在这份等价计算在本机跑不完一夜、并写下计时之后，才允许改名为 `imputable_under_20pct` 的降级结果，且不得叫做“可补”。
3. **主单位是逐格。** 464×970 每格一个标签。位点只给等位计数徽标，不给一个盖住多等位的总标签。`*` 沿用 `wave_alleles.py`，不是缺失（实现口径见 §16）。
4. **B 的预算。** k 网格为 `0, 10, 25, 50, 100, 200, 400, 800, 970`。页面默认同时给出 k=100 和 k=200，不单封一个“最优 k”。`total_typed_sites = |must_type ∪ anchors|`，这条总数是 x 轴。`|must_type|` 大于预算时，anchors 为空，按训练折里稀有/缺失等位多少截断 must_type，并报告覆盖比例。随机基线 5 次重复。选点只用训练折，规则是可解释排序，不是逐步重跑补全的贪心搜索：rare-aware 按该位点在训练折承载的稀有或缺失等位多少排序；overall 按训练折列熵排序。两条曲线都要。**默认推荐集合是 rare-aware。** k=0 只画 majority 和 NN，标明未部署基线（实现口径见 §16）。
5. **C 以个体为主。** 232 人全部计算 `private_rare_alleles`（不跑模型）。`rare_accuracy_drop` 只在冻结的 **64** 个目标个体上估计，种子 `20261217`；人群表匹配率 ≥ 80% 时按 `pop` 分层抽样，否则在 232 人里简单随机。目标集不含被移除的个体。名称写 `reference_drop_on_frozen_targets`，n_target=64。不跑 232×231，也不把这份结果叫做全体留一。用种子 `20261218` 再抽 64 人做一次敏感性。次排序才是 hap（实现口径见 §16）。
6. **人群表。** 主表是 1000 Genomes phase 3 的 `integrated_call_samples_v3.20130502.ALL.panel`，字段原样保留 `sample`、`pop`、`super_pop`、`gender`。`family_id` 只从 1000 Genomes 的 `20130606_sample_info.txt`（或同栏目的后继文件）的 `Family ID` 读取；没有这一列就写 null，亲缘继续只用 `human_m2_audit.json`。别名只允许官方同义词表里有的行，整张表哈希后入库；不允许手写别名。CHM13 若不在表里：`match=unmatched`，`role=reference`，population 为 null。HPRC year-1 小表只作覆盖对照，不作主人群来源，因为它盖不住这 232 人。URL 404 就停，不换一张没记录的表（实现口径见 §16）。
7. **拷贝数。** v1.0 的 `cn` 为 null。基因层用已经切好的 GENCODE v47（`c4.genes.json`），不另下一版 GTF。以后若要打开 CN，须同时满足：≥100 / 232 个样本精确匹配、单位是二倍体样本而不是单倍型、一致率 ≥ 0.90；否则维持 null。
8. **模型。** 格子上只有 `attention_v2`。NN 和 majority 只出现在模型卡，以及 B 的 k=0 基线，不产生 A 的标签，也不参与选点。Li–Stephens、hybrid、GRU 只在模型卡，不进入 k=0。界面在数据包验收之后再改；图例要能表示多等位，不能停在 0/1/缺失。
9. **CFH。** 本轮不做（现已纳入决策包，见 §16）。
10. **外部真值。** 本轮只有内部留出。HGSVC3 与这批样本重叠，不当作独立验证。限制写进 provenance 和界面。

---

## 14. 已知缺口/风险（不要假装没有）

- 逐位 970 的 OOF 需要新推理；现有公开结果不足；v2 per-window mask 需要新推理。
- C4 稀有箱 n=3,758（不是合池 52,023）；per-site 更小；标签阈值要防小样本噪声。
- 232 个体的参考面板不是人群代表性面板；population 标签只是 HPRC sample 表的字段，不是遗传祖源检测；CHM13 可能未匹配。
- 参考面板含相关个体（C4 159 对 flagged、130 对跨折）；A/C 需 relatedness 敏感性。
- C4 多等位 SV 与长 alt；`*`、`.` 不能混；现站图例 0/1/缺失需要更新。
- CFH 无 M2；不能承诺“另外五个窗口”全部可做；C4 后是另外四个（现已覆盖六窗，见 §16）。
- 无外部队列验证前，只能称“内部留出、基于 464 hap 的参考面板”；不构成临床/新样本保证。
- 计算量：单点留出（464×970）与 LOO（232×232 目标/参考）可能很重；先评估预算并冻结抽样方案。

---

## 15. 不在本轮做的事（再确认）

- 不做全量 GBZ thread→sample 映射；不把 `thread_i` 写成样本。
- 不重训 M1/M2；不把 Li–Stephens/hybrid/GRU 部署到格子。
- 不做 E. coli 主线；不做 CFH 决策；不做其他四个窗口的基因层（CFH 与其余窗口的基因层现已纳入，见 §16）。
- 不做临床/诊断声明；不编造 population/CN。
- 不先改 UI；先把 `c4.labels/panels/loo/samples/genes` 做出来并通过验收。

---

*v1.0 已冻结。阈值、折、种子见 §13，实现时写入 `c4.provenance.json`。*

---

## 16. 实现记录（2026-12-30 补记）

§1–§15 保留 v1.0 冻结时的原文，便于对照。本节记录 `pipeline/decision_c4.py` 的实际口径；两者不一致时，阅读结果以本节为准。阈值、种子、模型超参和 `protocol_version` 字符串都没有改，也没有重训或重算任何结果。

1. **窗口范围（§1、§9、§11.8、§12.7、§13.9、§14、§15）。** 决策包覆盖六个窗口。C4 为 `c4-decision-1.0`，`mhc-ii`、`amy1`、`lpa`、`kir`、`cfh` 为 `m2-decision-1.0`。CFH 的等位矩阵（464×2481）已从本机 wave VCF 抽出，直接套用冻结的 `attention_v2`。M2 位点块评估（`human_m2_attention_v2.json` 的 `per_window`）仍只有五个窗口，CFH 没有这项评估，也不在合池数字里。CFH 的亲缘统计按同一规则在本窗计算，存于 `results/decision/cfh/cfh.relatedness.json`。六窗都有 GENCODE v47 基因层，`cn` 均为 null。
2. **`*` 等位（§1.1、§4.3、§11.1、§13.3）。** `wave_alleles.py` 把编号大于 35 的等位统一记为 `*`，不同等位无法区分。冻结编码器 `human_m2.encode_calls` 把它当作缺失。目标等位为 `*` 的格子标 `?`，原因码 `allele_star`，与 `.` 的 `target_missing` 分开。在参考计数和缺失率里，`*` 同样按缺失计。六窗共 817 格：C4 22、MHC-II 54、LPA 280、KIR 461，AMY1 与 CFH 为 0。
3. **人群表（§13.6）。** 名册合并 1000 Genomes phase 3 panel 与 HPRC Release 2 样本表 `hprc_release2_sample_metadata.csv`。1000G 匹配 100/232，HPRC 匹配 232/232，229/232 有 population 缩写。两表都有时取 1000G 的 `pop`、`super_pop`、`gender`；否则取 HPRC 的 `population_abbreviation`、`sex`，`super_pop` 由 1000G 表中的对应关系补出。`family_id` 先取 1000G，缺失时取 HPRC。别名只用 HPRC 表的 `alternative_id`。CHM13 在 HPRC 表中，记 `role=reference`；HG002、HG005 记 `role=giab`；三者 population 为 null。HPRC 表的 URL 与 SHA-256 在 `*.samples.json` 的 `sources.hprc`，`*.provenance.json` 只记录 1000G 两张表的哈希。
4. **C 的目标抽取（§13.5）。** 主抽取按 1000G 匹配率（0.431 < 0.80）做简单随机抽样，`target_rule=simple_random_match_rate_below_0.80`，加入 HPRC 标签后没有重抽。换种子 `20261218` 的结果在 `sensitivity`。按 population 分层的重抽另存在 `population_stratified`（种子 `20261217`，无标签的 3 人归为一层），只作敏感性，不替换主抽取。
5. **必须位点与选点（§5.2、§13.4）。** `must_type` 由训练折矩阵直接判定：任一已观测等位频率 < 0.05 或出现次数 < 5，或整列无观测；不使用 A 的标签。rare-aware 按该位点上这类等位的观测总数降序排列，不计入缺失观测。overall 按列熵降序排列。两者都先取必须位点，再取其余位点。k=0 只给训练折众数，因为没有可见位点时 NN 无法计算距离。C4 以外的窗口在 `0, 10, 25, 50, 100, 200, 400, 800, 1600, 3200, 6400` 中取小于位点数的值，再加上全部位点数。
